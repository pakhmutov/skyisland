import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BoxGeometry, EdgesGeometry, LineSegments, Vector3 } from 'three';
import { key, overlapsPlayer, pickBlock, solid } from './world';
import { sendEdit } from './net';

const REACH = 6; // как далеко дотягивается рука
const OUTLINE = new EdgesGeometry(new BoxGeometry(1.004, 1.004, 1.004));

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
            const hit = pickBlock(camera.position, camera.getWorldDirection(new Vector3()), REACH);
            if (!hit) return;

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
