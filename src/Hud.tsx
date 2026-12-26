import { useEffect, useState } from 'react';
import { getResetAt, serverNow } from './net';

const read = () =>
    getResetAt() ? Math.max(0, Math.ceil(getResetAt() / 1000 - serverNow())) : null;

// таймер до отката мира
export function Hud() {
    const [left, setLeft] = useState(read);
    useEffect(() => {
        const timer = setInterval(() => setLeft(read()), 200);
        return () => clearInterval(timer);
    }, []);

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
        </div>
    );
}
