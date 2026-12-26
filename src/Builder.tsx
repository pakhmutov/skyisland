import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
    Box3,
    BoxGeometry,
    Camera,
    EdgesGeometry,
    LineSegments,
    Mesh,
    Ray,
    Raycaster,
    Vector2,
    Vector3,
} from 'three';
import {
    BLOCK_TYPES,
    POSES,
    W,
    isProtected,
    key,
    overlapsPlayer,
    pickBlock,
    playerBody,
    solid,
    type Hit,
} from './world';
import { PLACE_EVERY } from './rules';
import { CRACKS } from './textures';
import { remotes, sendDig, sendEdit, sendPush, sendSwing, sendUndig } from './net';
import { isPlaying, isTouch, subscribePlaying, touch, touchActions } from './input';
import { playDig, playSwing } from './sound';
import { swingHand } from './swing';

const REACH = 6; // как далеко дотягивается рука
const PUSH_REACH = 3.5;
const OUTLINE = new EdgesGeometry(new BoxGeometry(1.004, 1.004, 1.004));

// ближайший игрок, в которого смотрим
function pickPlayer(from: Vector3, dir: Vector3) {
    const ray = new Ray(from, dir);
    const box = new Box3(),
        point = new Vector3();
    let best: { id: string; dist: number } | null = null;
    for (const [id, p] of remotes) {
        box.min.set(p.x - W, p.y, p.z - W);
        box.max.set(p.x + W, p.y + POSES[p.pose].h, p.z + W);
        if (!ray.intersectBox(box, point)) continue;
        const dist = point.distanceTo(from);
        if (dist <= PUSH_REACH && (!best || dist < best.dist)) best = { id, dist };
    }
    return best;
}

const raycaster = new Raycaster();

// с мышкой целимся в центр экрана, на телефоне туда, куда нажал палец
function aimDir(camera: Camera, at?: { x: number; y: number }) {
    if (!at) return camera.getWorldDirection(new Vector3());
    const x = (at.x / window.innerWidth) * 2 - 1;
    const y = 1 - (at.y / window.innerHeight) * 2;
    raycaster.setFromCamera(new Vector2(x, y), camera);
    return raycaster.ray.direction.clone();
}

// начатый блок: какой, сколько уже ломаем и отправили ли просьбу его убрать
type Dig = { key: string; time: number; asked: boolean };

// рамка на блоке под прицелом, ломание и постановка.
// Сами мир не меняем: просим сервер и ждём, пока он разошлёт изменение
export function Builder({ item }: { item: number }) {
    const outline = useRef<LineSegments>(null);
    const cracks = useRef<Mesh>(null);
    const buttons = useRef({ left: false, right: false });
    const dig = useRef<Dig | null>(null);
    const timers = useRef({ place: 0, swing: 0 });
    const camera = useThree((s) => s.camera);

    // чтобы и другие видели, что у нас в руке
    useEffect(() => {
        playerBody.item = item;
    }, [item]);

    const swing = () => {
        timers.current.swing = performance.now();
        swingHand();
        sendSwing();
    };

    // толкаем игрока, если он ближе блока
    const tryPush = (dir: Vector3) => {
        const target = pickPlayer(camera.position, dir);
        const hit = pickBlock(camera.position, dir, REACH);
        if (!target || (hit && hit.dist < target.dist)) return false;
        sendPush(target.id);
        return true;
    };

    const tryPlace = (dir: Vector3) => {
        const now = performance.now();
        if (item < 0 || now - timers.current.place < PLACE_EVERY) return;
        const hit = pickBlock(camera.position, dir, REACH);
        if (!hit) return;
        const x = hit.x + hit.nx,
            y = hit.y + hit.ny,
            z = hit.z + hit.nz;
        if (isProtected(x, z) || solid.has(key(x, y, z)) || overlapsPlayer(x, y, z)) return;
        timers.current.place = now;
        sendEdit(x, y, z, item);
        swing();
    };

    // ломаем, пока держим. Перевели прицел на другой блок: начинаем заново
    const keepDigging = (hit: Hit | null, dir: Vector3, delta: number) => {
        const active = isPlaying() && (buttons.current.left || touch.digging);
        const target = active ? pickPlayer(camera.position, dir) : null;
        const type =
            hit && !isProtected(hit.x, hit.z) ? solid.get(key(hit.x, hit.y, hit.z)) : undefined;
        if (!active || !hit || type === undefined || (target && target.dist < hit.dist)) {
            if (dig.current) sendUndig();
            dig.current = null;
            return 0;
        }

        const k = key(hit.x, hit.y, hit.z);
        if (dig.current?.key !== k) {
            dig.current = { key: k, time: 0, asked: false };
            sendDig(hit.x, hit.y, hit.z);
        }
        const d = dig.current;
        const need = BLOCK_TYPES[type].dig;
        d.time += delta;
        if (d.time >= need && !d.asked) {
            d.asked = true;
            sendEdit(hit.x, hit.y, hit.z, null);
        }
        // сервер промолчал: пробуем ещё раз
        if (d.time > need + 1) dig.current = null;
        if (performance.now() - timers.current.swing > 260) {
            swing();
            playDig(hit, type);
        }
        return Math.min(1, d.time / need);
    };

    useFrame((_, delta) => {
        for (const tap of touchActions.splice(0)) {
            const dir = aimDir(camera, tap);
            if (tryPush(dir)) {
                swing();
                playSwing();
            } else tryPlace(dir);
        }

        const dir = aimDir(camera, touch.aim ?? undefined);
        if (isPlaying() && buttons.current.right) tryPlace(dir);

        const hit = isTouch && !touch.aim ? null : pickBlock(camera.position, dir, REACH);
        const progress = keepDigging(hit, dir, delta);

        const o = outline.current!,
            c = cracks.current!;
        o.visible = hit !== null;
        c.visible = progress > 0;
        if (!hit) return;
        o.position.set(hit.x, hit.y, hit.z);
        c.position.copy(o.position);
        c.material = CRACKS[Math.min(CRACKS.length - 1, Math.floor(progress * CRACKS.length))];
    });

    useEffect(() => {
        if (isTouch) return;
        const onDown = (e: MouseEvent) => {
            if (!isPlaying()) return;
            if (e.button === 2) buttons.current.right = true;
            if (e.button === 0) {
                buttons.current.left = true;
                tryPush(aimDir(camera));
                swing();
                playSwing();
            }
        };
        const onUp = () => {
            buttons.current = { left: false, right: false };
        };
        // mousedown, а не pointerdown: вторая кнопка поверх зажатой первой приходит только так
        window.addEventListener('mousedown', onDown);
        window.addEventListener('mouseup', onUp);
        const unsubscribe = subscribePlaying(onUp);
        return () => {
            window.removeEventListener('mousedown', onDown);
            window.removeEventListener('mouseup', onUp);
            unsubscribe();
        };
    });

    return (
        <>
            <lineSegments ref={outline} geometry={OUTLINE}>
                <lineBasicMaterial color="#000" transparent opacity={0.6} />
            </lineSegments>
            <mesh ref={cracks} visible={false} material={CRACKS[0]}>
                <boxGeometry args={[1.003, 1.003, 1.003]} />
            </mesh>
        </>
    );
}
