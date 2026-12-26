import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Object3D, InstancedMesh, Color } from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { BLOCK_TYPES, solid, key, getBlocks, subscribeWorld, overlapsPlayer } from './world';
import { sendEdit } from './net';

const MAX = 50000; // сколько блоков можем нарисовать
const REACH = 6; // как далеко дотягивается рука

export function Chunk({ selected }: { selected: number }) {
    const ref = useRef<InstancedMesh>(null);
    const blocks = useSyncExternalStore(subscribeWorld, getBlocks);

    useLayoutEffect(() => {
        const mesh = ref.current!;
        const dummy = new Object3D();
        const color = new Color();
        mesh.count = Math.min(blocks.length, MAX);
        for (let i = 0; i < mesh.count; i++) {
            const b = blocks[i];
            dummy.position.set(b.x, b.y, b.z);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
            mesh.setColorAt(i, color.set(BLOCK_TYPES[b.type].color));
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
    }, [blocks]);

    const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        if (!document.pointerLockElement || e.distance > REACH) return;
        if (e.instanceId === undefined) return;
        const b = blocks[e.instanceId];

        // сами мир не меняем: просим сервер и ждём, пока он разошлёт изменение
        if (e.button === 0) {
            sendEdit(b.x, b.y, b.z, null);
        } else if (e.button === 2 && e.face) {
            const n = e.face.normal;
            const x = b.x + Math.round(n.x);
            const y = b.y + Math.round(n.y);
            const z = b.z + Math.round(n.z);
            if (solid.has(key(x, y, z)) || overlapsPlayer(x, y, z)) return;
            sendEdit(x, y, z, selected);
        }
    };

    return (
        <instancedMesh
            ref={ref}
            args={[undefined, undefined, MAX]}
            onPointerDown={onPointerDown}
            castShadow
            receiveShadow
        >
            <boxGeometry />
            <meshStandardMaterial />
        </instancedMesh>
    );
}
