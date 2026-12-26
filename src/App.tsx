import { useEffect, useState } from 'react';
import { Canvas, events } from '@react-three/fiber';
import { Stats } from '@react-three/drei';
import { Chunk } from './Chunk';
import { BLOCK_TYPES } from './world';
import { Hotbar } from './Hotbar';
import { Player } from './Player';
import { Players } from './Players';
import { Sky } from './Sky';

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
            <Canvas
                camera={{ fov: 75 }}
                events={(store) => ({
                    ...events(store),
                    compute(_e, state) {
                        state.pointer.set(0, 0);
                        state.raycaster.setFromCamera(state.pointer, state.camera);
                    },
                })}
                flat
                shadows="percentage"
            >
                <Chunk selected={selected} />
                <Player />
                <Players />
                <Sky />
                <Stats />
            </Canvas>

            <div
                style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    color: 'white',
                    fontSize: 24,
                    pointerEvents: 'none',
                }}
            >
                +
            </div>

            <Hotbar selected={selected} />
        </div>
    );
}
