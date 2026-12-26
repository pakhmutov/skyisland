import { useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Stats } from '@react-three/drei';
import { Chunk, BLOCK_TYPES } from './Chunk';
import { Hotbar } from './Hotbar';

export default function App() {
    const [selected, setSelected] = useState(0);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const n = Number(e.key) - 1;
            if (n >= 0 && n < BLOCK_TYPES.length) setSelected(n);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    return (
        <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
            <Canvas camera={{ position: [20, 20, 20] }}>
                <ambientLight intensity={0.5} />
                <directionalLight position={[5, 10, 5]} />
                <Chunk selected={selected} />
                <OrbitControls />
                <Stats />
            </Canvas>
            <Hotbar selected={selected} />
        </div>
    );
}
