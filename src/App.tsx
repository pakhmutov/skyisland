import { useEffect, useState, useSyncExternalStore } from 'react';
import { Canvas } from '@react-three/fiber';
import { Stats } from '@react-three/drei';
import { Builder } from './Builder';
import { Chunk } from './Chunk';
import { Hand } from './Hand';
import { Hotbar } from './Hotbar';
import { Hud } from './Hud';
import { Menu } from './Menu';
import { Particles } from './Particles';
import { Player } from './Player';
import { Players } from './Players';
import { Sky } from './Sky';
import { TouchControls } from './TouchControls';
import { isPlaying, isTouch, subscribePlaying } from './input';
import { BLOCK_TYPES } from './world';

export default function App() {
    const [selected, setSelected] = useState(0);
    const playing = useSyncExternalStore(subscribePlaying, isPlaying);

    useEffect(() => {
        const count = BLOCK_TYPES.length;
        const onKey = (e: KeyboardEvent) => {
            const n = Number(e.code.replace('Digit', '')) - 1; // code, а не key: с Shift цифры превращаются в знаки
            if (isPlaying() && n >= 0 && n < count) setSelected(n);
        };
        const onWheel = (e: WheelEvent) => {
            if (isPlaying())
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
        <div className="game">
            {/* у телефонов очень плотные экраны, полное разрешение им не по силам */}
            <Canvas
                flat
                shadows="percentage"
                camera={{ fov: 75 }}
                dpr={isTouch ? [1, 1.5] : [1, 2]}
            >
                <Chunk />
                <Player />
                <Builder selected={selected} />
                <Hand selected={selected} />
                <Particles />
                <Players />
                <Sky />
                {import.meta.env.DEV && <Stats />}
            </Canvas>

            {!isTouch && (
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
            )}

            <Hud />
            {isTouch && <TouchControls />}
            {playing && <Hotbar selected={selected} onSelect={setSelected} />}
            <Menu />
        </div>
    );
}
