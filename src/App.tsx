import { useEffect, useSyncExternalStore } from 'react';
import { Canvas } from '@react-three/fiber';
import { Stats } from '@react-three/drei';
import { Builder } from './Builder';
import { Chunk } from './Chunk';
import { Hand } from './Hand';
import { Hill } from './Hill';
import { Hotbar } from './Hotbar';
import { Hud } from './Hud';
import { InventoryPanel } from './InventoryPanel';
import { Menu } from './Menu';
import { OtherDigs } from './OtherDigs';
import { Particles } from './Particles';
import { Player } from './Player';
import { Players } from './Players';
import { Scoreboard } from './Scoreboard';
import { Sky } from './Sky';
import { Sounds } from './Sounds';
import { TouchControls } from './TouchControls';
import { isPlaying, isTouch, subscribePlaying } from './input';
import { SLOTS, getInventory, selectSlot, subscribeInventory } from './inventory';

export default function App() {
    const { slots, selected } = useSyncExternalStore(subscribeInventory, getInventory);
    const item = slots[selected];
    const playing = useSyncExternalStore(subscribePlaying, isPlaying);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const n = Number(e.code.replace('Digit', '')) - 1; // code, а не key: с Shift цифры превращаются в знаки
            if (isPlaying() && n >= 0 && n < SLOTS) selectSlot(n);
        };
        const onWheel = (e: WheelEvent) => {
            if (!isPlaying()) return;
            const step = Math.sign(e.deltaY || e.deltaX);
            selectSlot((getInventory().selected + step + SLOTS) % SLOTS);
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
                <Builder item={item} />
                <Hand item={item} />
                <Particles />
                <Sounds />
                <Hill />
                <OtherDigs />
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
            <Scoreboard />
            {isTouch && <TouchControls />}
            {playing && <Hotbar />}
            <InventoryPanel />
            <Menu />
        </div>
    );
}
