import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Object3D, InstancedMesh, Color } from 'three';
import type { ThreeEvent } from '@react-three/fiber';

const SIZE = 16;

export const BLOCK_TYPES = [
    { name: 'grass', color: '#4caf50' },
    { name: 'dirt', color: '#8d6e63' },
    { name: 'stone', color: '#9e9e9e' },
    { name: 'wood', color: '#a1887f' },
    { name: 'sand', color: '#e6d690' },
];

type Block = { x: number; y: number; z: number; type: number };

export const solid = new Set<string>();
export const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

function generate(): Block[] {
    const list: Block[] = [];
    for (let x = 0; x < SIZE; x++)
        for (let z = 0; z < SIZE; z++) {
            const h = Math.floor(4 + Math.sin(x / 3) * 2 + Math.cos(z / 4) * 2);
            for (let y = 0; y < h; y++) {
                const type = y === h - 1 ? 0 : y > h - 4 ? 1 : 2;
                list.push({ x, y, z, type });
            }
        }
    return list;
}

export function Chunk({ selected }: { selected: number }) {
    const ref = useRef<InstancedMesh>(null);
    const [blocks, setBlocks] = useState(generate);

    useLayoutEffect(() => {
        solid.clear();
        blocks.forEach((b) => solid.add(key(b.x, b.y, b.z)));
        const mesh = ref.current!;
        const dummy = new Object3D();
        const color = new Color();
        blocks.forEach((b, i) => {
            dummy.position.set(b.x, b.y, b.z);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
            mesh.setColorAt(i, color.set(BLOCK_TYPES[b.type].color));
        });
        mesh.count = blocks.length;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
    }, [blocks]);

    const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        if (!document.pointerLockElement) return;
        const id = e.instanceId;
        if (id === undefined) return;

        if (e.button === 0) {
            setBlocks((prev) => prev.filter((_, i) => i !== id));
            return;
        }

        if (e.button === 2 && e.face) {
            const b = blocks[id];
            const n = e.face.normal;
            const pos = { x: b.x + n.x, y: b.y + n.y, z: b.z + n.z };
            if (solid.has(key(pos.x, pos.y, pos.z))) return;
            setBlocks((prev) => [...prev, { ...pos, type: selected }]);
        }
    };

    return (
        <instancedMesh ref={ref} args={[undefined, undefined, 20000]} onPointerDown={onPointerDown}>
            <boxGeometry />
            <meshStandardMaterial />
        </instancedMesh>
    );
}
