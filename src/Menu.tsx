import { useEffect, useState } from 'react';
import { loadName, setName } from './net';

// виден, пока мышка не захвачена: при входе и после Escape
export function Menu() {
    const [open, setOpen] = useState(true);
    const [name, change] = useState(loadName);

    useEffect(() => {
        const onLock = () => setOpen(!document.pointerLockElement);
        document.addEventListener('pointerlockchange', onLock);
        return () => document.removeEventListener('pointerlockchange', onLock);
    }, []);

    return (
        <div
            style={{
                position: 'absolute',
                inset: 0,
                display: open ? 'grid' : 'none',
                placeItems: 'center',
                background: 'rgba(0,0,0,0.45)',
                color: 'white',
                font: '16px monospace',
                textAlign: 'center',
            }}
        >
            <div style={{ display: 'grid', gap: 14, width: 'min(420px, 90vw)' }}>
                <h1
                    style={{
                        margin: 0,
                        fontSize: 42,
                        color: 'white',
                        textShadow: '3px 3px 0 #1b3a14',
                    }}
                >
                    Sky Island
                </h1>
                <p style={{ margin: 0 }}>Multiplayer voxel sandbox in your browser</p>
                <input
                    value={name}
                    maxLength={16}
                    placeholder="Your name"
                    aria-label="Your name"
                    onChange={(e) => change(e.target.value)}
                    style={{
                        padding: 12,
                        font: 'inherit',
                        background: '#111',
                        color: 'white',
                        border: '2px solid #888',
                    }}
                />
                <button
                    id="play"
                    onClick={() => setName(name)}
                    style={{
                        padding: 12,
                        font: 'bold 18px monospace',
                        background: '#4f9a3a',
                        color: 'white',
                        border: '2px solid #1b3a14',
                        cursor: 'pointer',
                    }}
                >
                    Play
                </button>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>
                    WASD move · Space jump · double W sprint
                    <br />
                    Shift crouch · C crawl
                    <br />
                    1–6 or wheel pick a block
                    <br />
                    Left click break or push · Right click place
                    <br />
                    Esc menu
                </p>
            </div>
        </div>
    );
}
