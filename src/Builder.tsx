import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Box3, BoxGeometry, EdgesGeometry, LineSegments, Ray, Vector3 } from 'three';
import { POSES, W, key, overlapsPlayer, pickBlock, solid } from './world';
import { getEnergy, remotes, sendEdit, sendPush, sendSwing, showTired } from './net';
import { swingHand } from './swing';

const REACH = 6; // как далеко дотягивается рука
const OUTLINE = new EdgesGeometry(new BoxGeometry(1.004, 1.004, 1.004));

const PUSH_REACH = 3.5;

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

// рамка на блоке под прицелом, ломание и постановка
export function Builder({ selected }: { selected: number }) {
    const outline = useRef<LineSegments>(null);
    const camera = useThree((s) => s.camera);

    useFrame(() => {
        const hit = pickBlock(camera.position, camera.getWorldDirection(new Vector3()), REACH);
        const o = outline.current!;
        o.visible = hit !== null;
        if (hit) o.position.set(hit.x, hit.y, hit.z);
    });

    useEffect(() => {
        const onDown = (e: PointerEvent) => {
            if (!document.pointerLockElement) return;
            if (e.button !== 0 && e.button !== 2) return;
            const dir = camera.getWorldDirection(new Vector3());
            const hit = pickBlock(camera.position, dir, REACH);
            swingHand();
            sendSwing();

            // игрок ближе блока: толкаем его
            const target = e.button === 0 ? pickPlayer(camera.position, dir) : null;
            if (target && (!hit || target.dist < hit.dist)) return sendPush(target.id);
            if (!hit) return;
            if (getEnergy() < 1) return showTired();

            // сами мир не меняем: просим сервер и ждём, пока он разошлёт изменение
            if (e.button === 0) sendEdit(hit.x, hit.y, hit.z, null);
            if (e.button === 2) {
                const x = hit.x + hit.nx,
                    y = hit.y + hit.ny,
                    z = hit.z + hit.nz;
                if (!solid.has(key(x, y, z)) && !overlapsPlayer(x, y, z))
                    sendEdit(x, y, z, selected);
            }
        };
        window.addEventListener('pointerdown', onDown);
        return () => window.removeEventListener('pointerdown', onDown);
    }, [camera, selected]);

    return (
        <lineSegments ref={outline} geometry={OUTLINE}>
            <lineBasicMaterial color="#000" transparent opacity={0.6} />
        </lineSegments>
    );
}
