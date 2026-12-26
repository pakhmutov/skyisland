import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group, Mesh } from 'three';
import { digs } from './net';
import { CRACKS } from './textures';
import { BLOCK_TYPES, key, solid } from './world';

const MAX = 12; // больше одновременно не рисуем, этого хватит с запасом

// трещины на блоках, которые ломают другие игроки
export function OtherDigs() {
    const group = useRef<Group>(null);

    useFrame(() => {
        const meshes = group.current!.children as Mesh[];
        const now = performance.now();
        let used = 0;
        for (const [id, d] of digs) {
            const type = solid.get(key(d.x, d.y, d.z));
            const passed = (now - d.at) / 1000;
            // блока уже нет, или игрок пропал посреди ломания
            if (type === undefined || passed > BLOCK_TYPES[type].dig + 1) {
                digs.delete(id);
                continue;
            }
            if (used === MAX) break;
            const stage = Math.floor((passed / BLOCK_TYPES[type].dig) * CRACKS.length);
            const mesh = meshes[used++];
            mesh.visible = true;
            mesh.position.set(d.x, d.y, d.z);
            mesh.material = CRACKS[Math.min(CRACKS.length - 1, stage)];
        }
        for (let i = used; i < MAX; i++) meshes[i].visible = false;
    });

    return (
        <group ref={group}>
            {Array.from({ length: MAX }, (_, i) => (
                <mesh key={i} visible={false} material={CRACKS[0]}>
                    <boxGeometry args={[1.004, 1.004, 1.004]} />
                </mesh>
            ))}
        </group>
    );
}
