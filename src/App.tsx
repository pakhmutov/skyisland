import { useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Stats } from '@react-three/drei';
import { Builder } from './Builder';
import { Chunk } from './Chunk';
import { Hand } from './Hand';
import { Hotbar } from './Hotbar';
import { Hud } from './Hud';
import { Menu } from './Menu';
import { Player } from './Player';
import { Players } from './Players';
import { Sky } from './Sky';
import { BLOCK_TYPES } from './world';

export default function App() {
    const [selected, setSelected] = useState(0);

    useEffect(() => {
        const count = BLOCK_TYPES.length;
        const onKey = (e: KeyboardEvent) => {
            const n = Number(e.code.replace('Digit', '')) - 1; // code, а не key: с Shift цифры превращаются в знаки
            if (document.pointerLockElement && n >= 0 && n < count) setSelected(n);
        };
        const onWheel = (e: WheelEvent) => {
            if (document.pointerLockElement)
                setSelected((s) => (s + Math.sign(e.deltaY || e.deltaX) + count) % count);
        };
        window.addEventListener('keydown', onKey);
        window.addEventListener('wheel', onWheel);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('wheel', onWheel);
        };
    }, []);

    return (
        <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
            <Canvas flat shadows="percentage" camera={{ fov: 75 }}>
                <Chunk />
                <Player />
                <Builder selected={selected} />
                <Hand />
                <Players />
                <Sky />
                {import.meta.env.DEV && <Stats />}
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
            <Hud />
            <Menu />
        </div>
    );
}
