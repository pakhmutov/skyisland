import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group, Vector3 } from 'three';
import { connect, getIds, remotes, sendMove, subscribe } from './net';
import { playerPos } from './world';

const SEND_EVERY = 0.05; // шлём свою позицию 20 раз в секунду
const SHIRTS = ['#e53935', '#1e88e5', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1'];

function Avatar({ id }: { id: string }) {
    const group = useRef<Group>(null);
    const ready = useRef(false);
    const shirt = SHIRTS[parseInt(id.slice(0, 4), 16) % SHIRTS.length];

    useFrame((_, delta) => {
        const g = group.current;
        const target = remotes.get(id);
        if (!g || !target) return;

        // позиция приходит 20 раз в секунду, а кадров 60: плавно догоняем
        const k = ready.current ? 1 - Math.exp(-15 * delta) : 1;
        ready.current = true;
        g.position.x += (target.x - g.position.x) * k;
        g.position.y += (target.y - g.position.y) * k;
        g.position.z += (target.z - g.position.z) * k;

        // поворачиваемся по короткой стороне
        const turn = target.ry - g.rotation.y;
        g.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
    });

    return (
        <group ref={group}>
            <mesh castShadow position={[0, 0.35, 0]}>
                <boxGeometry args={[0.45, 0.7, 0.25]} />
                <meshStandardMaterial color="#37474f" />
            </mesh>
            <mesh castShadow position={[0, 1, 0]}>
                <boxGeometry args={[0.6, 0.6, 0.3]} />
                <meshStandardMaterial color={shirt} />
            </mesh>
            <mesh castShadow position={[0, 1.55, 0]}>
                <boxGeometry args={[0.45, 0.45, 0.45]} />
                <meshStandardMaterial color="#ffcc99" />
            </mesh>
            {/* глаза, чтобы было видно, куда смотрит */}
            {[-0.1, 0.1].map((x) => (
                <mesh key={x} position={[x, 1.58, 0.23]}>
                    <boxGeometry args={[0.08, 0.08, 0.02]} />
                    <meshStandardMaterial color="#212121" />
                </mesh>
            ))}
        </group>
    );
}

export function Players() {
    const ids = useSyncExternalStore(subscribe, getIds);
    const elapsed = useRef(0);

    useEffect(() => connect(), []);

    useFrame(({ camera }, delta) => {
        elapsed.current += delta;
        if (elapsed.current < SEND_EVERY) return;
        elapsed.current = 0;
        const look = camera.getWorldDirection(new Vector3());
        sendMove({
            x: playerPos.x,
            y: playerPos.y,
            z: playerPos.z,
            ry: Math.atan2(look.x, look.z),
        });
    });

    return ids.map((id) => <Avatar key={id} id={id} />);
}
