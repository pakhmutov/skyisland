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

    const onClick = (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        const id = e.instanceId;
        if (id === undefined) return;
        setBlocks((prev) => prev.filter((_, i) => i !== id));
    };

    const onContextMenu = (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        e.nativeEvent.preventDefault();
        const id = e.instanceId;
        if (id === undefined || !e.face) return;
        const b = blocks[id];
        const n = e.face.normal;
        const pos = { x: b.x + n.x, y: b.y + n.y, z: b.z + n.z };
        if (blocks.some((o) => o.x === pos.x && o.y === pos.y && o.z === pos.z)) return;
        setBlocks((prev) => [...prev, { ...pos, type: selected }]);
    };

    return (
        <instancedMesh
            ref={ref}
            args={[undefined, undefined, 20000]}
            onClick={onClick}
            onContextMenu={onContextMenu}
        >
            <boxGeometry />
            <meshStandardMaterial />
        </instancedMesh>
    );
}
