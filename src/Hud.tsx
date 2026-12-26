import { useEffect, useState } from 'react';
import { getEnergy, getResetAt, lastTired, serverNow } from './net';
import { ENERGY_MAX } from './rules';

const read = () => ({
    left: getResetAt() ? Math.max(0, Math.ceil(getResetAt() / 1000 - serverNow())) : null,
    energy: getEnergy(),
    tired: performance.now() - lastTired() < 400,
});

// таймер до отката мира и запас блоков
export function Hud() {
    const [hud, setHud] = useState(read);
    useEffect(() => {
        const timer = setInterval(() => setHud(read()), 100);
        return () => clearInterval(timer);
    }, []);

    const { left, energy, tired } = hud;
    const soon = left !== null && left <= 10;

    return (
        <div
            style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                color: 'white',
                font: '14px monospace',
            }}
        >
            {left !== null && (
                <div
                    style={{
                        position: 'absolute',
                        top: 12,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        padding: '6px 10px',
                        background: soon ? 'rgba(170,30,30,0.8)' : 'rgba(0,0,0,0.45)',
                        fontSize: soon ? 22 : 14,
                        whiteSpace: 'nowrap',
                    }}
                >
                    Island resets in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
                </div>
            )}
            {energy < ENERGY_MAX && (
                <div
                    style={{
                        position: 'absolute',
                        bottom: 88,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        width: 330,
                        height: 8,
                        background: 'rgba(0,0,0,0.45)',
                        outline: tired ? '2px solid #ff5252' : 'none',
                    }}
                >
                    <div
                        style={{
                            width: `${(energy / ENERGY_MAX) * 100}%`,
                            height: '100%',
                            background: energy < 4 ? '#ff7043' : '#8bd450',
                        }}
                    />
                </div>
            )}
        </div>
    );
}
