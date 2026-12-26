import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { PointerLockControls } from '@react-three/drei';
import { Vector3 } from 'three';
import { collides, playerPos } from './world';

const EYE = 1.6;
const SPEED = 5,
    JUMP = 8,
    GRAVITY = 25;
const SPAWN = new Vector3(8, 20, 8);

export function Player() {
    const keys = useRef<Record<string, boolean>>({});
    const pos = useRef(SPAWN.clone());
    const vel = useRef(new Vector3());
    const onGround = useRef(false);

    useEffect(() => {
        const down = (e: KeyboardEvent) => {
            // пока открыто меню, буквы идут в поле с ником, а не в игру
            if (document.pointerLockElement) keys.current[e.code] = true;
        };
        const up = (e: KeyboardEvent) => {
            keys.current[e.code] = false;
        };
        const release = () => {
            keys.current = {};
        };
        window.addEventListener('keydown', down);
        window.addEventListener('keyup', up);
        document.addEventListener('pointerlockchange', release);
        return () => {
            window.removeEventListener('keydown', down);
            window.removeEventListener('keyup', up);
            document.removeEventListener('pointerlockchange', release);
        };
    }, []);

    useFrame(({ camera }, delta) => {
        const dt = Math.min(delta, 0.05);
        const k = keys.current;
        const p = pos.current;
        const v = vel.current;

        const forward = camera.getWorldDirection(new Vector3()).setY(0).normalize();
        const right = new Vector3().crossVectors(forward, camera.up).normalize();

        const move = new Vector3();
        if (k.KeyW) move.add(forward);
        if (k.KeyS) move.sub(forward);
        if (k.KeyD) move.add(right);
        if (k.KeyA) move.sub(right);
        move.normalize().multiplyScalar(SPEED * dt);

        if (k.Space && onGround.current) v.y = JUMP;
        v.y -= GRAVITY * dt;

        p.x += move.x;
        if (collides(p)) p.x -= move.x;
        p.z += move.z;
        if (collides(p)) p.z -= move.z;

        const dy = v.y * dt;
        p.y += dy;
        onGround.current = false;
        if (collides(p)) {
            p.y -= dy;
            if (v.y < 0) onGround.current = true;
            v.y = 0;
        }

        if (p.y < -30) {
            p.copy(SPAWN);
            v.set(0, 0, 0);
        }
        camera.position.set(p.x, p.y + EYE, p.z);
        playerPos.copy(p);
    });

    // мышку захватывает только кнопка Play
    return <PointerLockControls selector="#play" />;
}
