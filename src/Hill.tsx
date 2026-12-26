import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, Color, DoubleSide, MeshBasicMaterial } from 'three';
import { getHill } from './net';
import { HILL_TOP } from './world';

const FREE = new Color('#dfe9ff'),
    HELD = new Color('#ffc83d'),
    FIGHT = new Color('#ff4b3a');

// столб света над горой: видно с любого края острова и сразу понятно, что там творится
export function Hill() {
    const material = useRef<MeshBasicMaterial>(null);

    useFrame(({ clock }, delta) => {
        const { king, fight } = getHill();
        const m = material.current!;
        m.color.lerp(fight ? FIGHT : king ? HELD : FREE, 1 - Math.exp(-6 * delta));
        m.opacity = 0.2 + Math.sin(clock.elapsedTime * (fight ? 9 : 2)) * 0.05;
    });

    return (
        <mesh position={[0, HILL_TOP + 40.5, 0]}>
            <boxGeometry args={[1.2, 80, 1.2]} />
            <meshBasicMaterial
                ref={material}
                transparent
                fog={false}
                depthWrite={false}
                side={DoubleSide}
                blending={AdditiveBlending}
            />
        </mesh>
    );
}
