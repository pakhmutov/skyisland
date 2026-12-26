import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, InstancedMesh, Object3D, Vector3 } from 'three';
import { onBreak } from './net';
import { BLOCK_TYPES, key, solid } from './world';

const MAX = 240;
const PER_BLOCK = 16;
const LIFE = 0.8; // секунд

type Bit = { pos: Vector3; vel: Vector3; left: number; size: number };

// крошки от сломанных блоков
export function Particles() {
    const mesh = useRef<InstancedMesh>(null);
    const bits = useRef<Bit[]>([]);
    const next = useRef(0);

    useEffect(
        () =>
            onBreak((x, y, z, type) => {
                const color = new Color();
                for (let i = 0; i < PER_BLOCK; i++) {
                    const slot = next.current++ % MAX; // самые старые крошки уступают место
                    const rnd = () => Math.random() - 0.5;
                    bits.current[slot] = {
                        pos: new Vector3(x + rnd() * 0.8, y + rnd() * 0.8, z + rnd() * 0.8),
                        vel: new Vector3(rnd() * 4, 1 + Math.random() * 3, rnd() * 4),
                        left: LIFE * (0.6 + Math.random() * 0.4),
                        size: 0.06 + Math.random() * 0.08,
                    };
                    color.set(BLOCK_TYPES[type].color).multiplyScalar(0.7 + Math.random() * 0.4);
                    mesh.current!.setColorAt(slot, color);
                }
                mesh.current!.instanceColor!.needsUpdate = true;
            }),
        [],
    );

    useFrame((_, delta) => {
        const m = mesh.current!;
        const dt = Math.min(delta, 0.05);
        const dummy = new Object3D();
        let alive = false;
        for (let i = 0; i < bits.current.length; i++) {
            const b = bits.current[i];
            if (b.left > 0) {
                alive = true;
                b.left -= dt;
                b.vel.y -= 18 * dt;
                const y = b.pos.y + b.vel.y * dt;
                // упала на блок: лежит
                if (solid.has(key(Math.round(b.pos.x), Math.round(y), Math.round(b.pos.z)))) {
                    b.vel.set(0, 0, 0);
                } else {
                    b.pos.addScaledVector(b.vel, dt);
                }
            }
            dummy.position.copy(b.pos);
            dummy.scale.setScalar(b.left > 0 ? b.size * Math.min(1, b.left * 5) : 0);
            dummy.updateMatrix();
            m.setMatrixAt(i, dummy.matrix);
        }
        m.visible = alive;
        m.count = bits.current.length;
        m.instanceMatrix.needsUpdate = alive;
    });

    return (
        <instancedMesh ref={mesh} args={[undefined, undefined, MAX]} frustumCulled={false}>
            <boxGeometry />
            <meshLambertMaterial />
        </instancedMesh>
    );
}
