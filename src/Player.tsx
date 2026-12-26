import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PointerLockControls } from '@react-three/drei';
import { Camera, Euler, MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { CRAWL, CROUCH, POSES, STAND, collides, playerBody, playerPos } from './world';
import { onTick, takeSpawn, takePush } from './net';
import { isPlaying, isTouch, subscribePlaying, touch } from './input';
import { getSettings, subscribeSettings } from './settings';

const JUMP = 8,
    GRAVITY = 25;
const SPRINT = 7.5,
    DOUBLE_TAP = 300; // бег: два быстрых W, мс между нажатиями
const PUSH_SPEED = 11,
    PUSH_UP = 6;
const SPRINT_FOV = 9; // на сколько шире обзор на бегу
const LOOK_SPEED = 0.005; // радиан на пиксель, когда крутим камеру пальцем
const SPAWN = new Vector3(8, 20, 8);

export function Player() {
    const keys = useRef<Record<string, boolean>>({});
    const pos = useRef(SPAWN.clone());
    const vel = useRef(new Vector3());
    const onGround = useRef(false);
    const eye = useRef(POSES[STAND].eye);
    const sprint = useRef(false);
    const crawl = useRef(false);
    const { fov: baseFov, mouse } = useSyncExternalStore(subscribeSettings, getSettings);

    useEffect(() => {
        let lastW = 0;
        const down = (e: KeyboardEvent) => {
            // пока открыто меню, буквы идут в поле с ником, а не в игру
            if (!isPlaying() || e.repeat) return;
            keys.current[e.code] = true;
            if (e.code === 'KeyC') crawl.current = !crawl.current;
            if (e.code === 'Space') crawl.current = false;
            if (e.code === 'KeyW') {
                if (e.timeStamp - lastW < DOUBLE_TAP) sprint.current = true;
                lastW = e.timeStamp;
            }
        };
        const up = (e: KeyboardEvent) => {
            keys.current[e.code] = false;
            if (e.code === 'KeyW') sprint.current = false;
        };
        const release = () => {
            keys.current = {};
            sprint.current = false;
        };
        window.addEventListener('keydown', down);
        window.addEventListener('keyup', up);
        window.addEventListener('blur', release);
        const unsubscribe = subscribePlaying(release);
        return () => {
            window.removeEventListener('keydown', down);
            window.removeEventListener('keyup', up);
            window.removeEventListener('blur', release);
            unsubscribe();
        };
    }, []);

    const get = useThree((s) => s.get);

    const step = (camera: Camera, delta: number) => {
        const dt = Math.min(delta, 0.05);
        const k = keys.current;
        const p = pos.current;
        const v = vel.current;

        // забрали персонажа из другой вкладки: продолжаем с того же места
        const spawn = takeSpawn();
        if (spawn) {
            p.set(spawn.x, spawn.y, spawn.z);
            v.set(0, 0, 0);
        }

        // крутим камеру пальцем
        if (touch.lookX || touch.lookY) {
            const look = new Euler().setFromQuaternion(camera.quaternion, 'YXZ');
            look.y -= touch.lookX * LOOK_SPEED * mouse;
            look.x = MathUtils.clamp(look.x - touch.lookY * LOOK_SPEED * mouse, -1.57, 1.57);
            camera.quaternion.setFromEuler(look);
            touch.lookX = touch.lookY = 0;
        }

        // мир откатился, и мы оказались внутри земли: поднимаемся на поверхность
        for (let i = 0; i < 64 && collides(p, POSES[playerBody.pose].h); i++)
            p.y = Math.round(p.y) + 0.5;

        // поза: если над головой блок, остаёмся пригнувшись
        let pose = crawl.current ? CRAWL : k.ShiftLeft ? CROUCH : isTouch ? touch.pose : STAND;
        while (pose < playerBody.pose && collides(p, POSES[pose].h)) pose++;
        playerBody.pose = pose;
        const { h, eye: eyeHeight, speed } = POSES[pose];

        const forward = camera.getWorldDirection(new Vector3()).setY(0).normalize();
        const right = new Vector3().crossVectors(forward, camera.up).normalize();

        const move = new Vector3();
        if (k.KeyW) move.add(forward);
        if (k.KeyS) move.sub(forward);
        if (k.KeyD) move.add(right);
        if (k.KeyA) move.sub(right);
        move.normalize();
        // джойстик можно отклонить наполовину и идти медленнее
        move.addScaledVector(forward, touch.y).addScaledVector(right, touch.x);
        const running = (sprint.current || touch.sprint) && pose === STAND;
        move.multiplyScalar(running ? SPRINT : speed);

        // нас толкнули
        const push = takePush();
        if (push) v.set(push.x * PUSH_SPEED, PUSH_UP, push.z * PUSH_SPEED);

        if ((k.Space || touch.jump) && onGround.current && pose !== CRAWL) v.y = JUMP;
        v.y -= GRAVITY * dt;

        // на корточках не падаем с края: шаг в пустоту отменяем
        const careful = pose === CROUCH && onGround.current && v.y < 0;
        const tryMove = (axis: 'x' | 'z') => {
            const before = p[axis];
            p[axis] += (move[axis] + v[axis]) * dt;
            const noFloor = careful && !collides(new Vector3(p.x, p.y - 0.2, p.z), h);
            const blocked = collides(p, h);
            // на телефоне сами запрыгиваем на ступеньку в один блок
            if (isTouch && blocked && onGround.current && pose === STAND && move[axis] !== 0) {
                if (!collides(new Vector3(p.x, p.y + 1.05, p.z), h)) v.y = JUMP;
            }
            if (blocked || noFloor) p[axis] = before;
        };
        tryMove('x');
        tryMove('z');
        // толчок гаснет, на земле быстрее
        const friction = Math.exp(-(onGround.current ? 8 : 2) * dt);
        v.x *= friction;
        v.z *= friction;

        const dy = v.y * dt;
        p.y += dy;
        onGround.current = false;
        if (collides(p, h)) {
            p.y -= dy;
            if (v.y < 0) onGround.current = true;
            v.y = 0;
        }

        if (p.y < -30) {
            p.copy(SPAWN);
            v.set(0, 0, 0);
        }

        eye.current = MathUtils.damp(eye.current, eyeHeight, 14, dt);
        camera.position.set(p.x, p.y + eye.current, p.z);
        playerPos.copy(p);

        // на бегу обзор чуть шире, так ощущается скорость
        if (camera instanceof PerspectiveCamera) {
            const fov = MathUtils.damp(
                camera.fov,
                running && move.lengthSq() > 0 ? baseFov + SPRINT_FOV : baseFov,
                10,
                dt,
            );
            if (Math.abs(fov - camera.fov) > 0.01) {
                camera.fov = fov;
                camera.updateProjectionMatrix();
            }
        }
    };

    useFrame(({ camera }, delta) => step(camera, delta));

    // окно свёрнуто или перекрыто: кадров нет, но падать и отлетать от толчков всё равно надо
    useEffect(() =>
        onTick(() => {
            if (document.hidden) step(get().camera, 0.05);
        }),
    );

    // мышку захватывают только кнопки меню с классом lock
    if (isTouch) return null;
    return <PointerLockControls selector=".lock" pointerSpeed={mouse} />;
}
