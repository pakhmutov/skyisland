import {
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
    type CSSProperties,
    type ReactNode,
} from 'react';
import { loadName, setName } from './net';
import { changeSettings, getSettings, subscribeSettings } from './settings';

const button: CSSProperties = {
    padding: 12,
    font: 'bold 18px monospace',
    color: 'white',
    background: '#4f9a3a',
    border: '2px solid #1b3a14',
    cursor: 'pointer',
};
const greyButton: CSSProperties = { ...button, background: '#555', borderColor: '#222' };
const panel: CSSProperties = {
    position: 'relative',
    display: 'grid',
    gap: 14,
    width: 'min(420px, 90vw)',
};

function Overlay({ show, children }: { show: boolean; children: ReactNode }) {
    return (
        <div
            style={{
                position: 'absolute',
                inset: 0,
                display: show ? 'grid' : 'none',
                placeItems: 'center',
                background: 'rgba(0,0,0,0.45)',
                color: 'white',
                font: '16px monospace',
                textAlign: 'center',
            }}
        >
            {children}
        </div>
    );
}

function NameInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
    return (
        <input
            value={value}
            maxLength={16}
            placeholder="Your name"
            aria-label="Your name"
            onChange={(e) => onChange(e.target.value)}
            style={{
                padding: 12,
                font: 'inherit',
                background: '#111',
                color: 'white',
                border: '2px solid #888',
            }}
        />
    );
}

function Slider(props: {
    label: string;
    text: string;
    value: number;
    min: number;
    max: number;
    step: number;
    onChange: (v: number) => void;
}) {
    return (
        <label style={{ display: 'grid', gap: 6, textAlign: 'left' }}>
            <span>
                {props.label}: {props.text}
            </span>
            <input
                type="range"
                min={props.min}
                max={props.max}
                step={props.step}
                value={props.value}
                onChange={(e) => props.onChange(Number(e.target.value))}
            />
        </label>
    );
}

const Help = () => (
    <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>
        WASD move · Space jump · double W sprint
        <br />
        Shift crouch · C crawl
        <br />
        1–6 or wheel pick a block
        <br />
        Left click break or push · Right click place
    </p>
);

// Кнопки с классом lock захватывают мышку, их слушает PointerLockControls.
// Он ищет их один раз при старте, поэтому меню прячем через display, а не убираем из дерева.
export function Menu() {
    const [locked, setLocked] = useState(false);
    const [joined, setJoined] = useState(false); // уже заходил в игру, дальше показываем только паузу
    const [page, setPage] = useState<'pause' | 'settings'>('pause');
    const [name, changeName] = useState(loadName);
    const resume = useRef<HTMLButtonElement>(null);
    const settings = useSyncExternalStore(subscribeSettings, getSettings);

    useEffect(() => {
        let tries = 0;
        let timer = 0;
        const onLock = () => {
            const on = !!document.pointerLockElement;
            setLocked(on);
            setPage('pause');
            if (on) setJoined(true);
            tries = 0;
        };
        // сразу после Escape Chrome около секунды не отдаёт мышку: пробуем ещё
        const onError = () => {
            if (tries++ < 5) timer = window.setTimeout(() => resume.current?.click(), 300);
        };
        document.addEventListener('pointerlockchange', onLock);
        document.addEventListener('pointerlockerror', onError);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('pointerlockchange', onLock);
            document.removeEventListener('pointerlockerror', onError);
        };
    }, []);

    const paused = joined && !locked;

    return (
        <>
            <Overlay show={!joined}>
                <div style={panel}>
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
                    <NameInput value={name} onChange={changeName} />
                    <button className="lock" style={button} onClick={() => setName(name)}>
                        Play
                    </button>
                    <Help />
                </div>
            </Overlay>

            <Overlay show={paused}>
                {/* клик мимо меню тоже возвращает в игру */}
                <div
                    className="lock"
                    style={{
                        position: 'absolute',
                        inset: 0,
                        display: page === 'pause' ? 'block' : 'none',
                    }}
                />
                <div
                    style={{
                        ...panel,
                        width: 'min(300px, 90vw)',
                        display: page === 'pause' ? 'grid' : 'none',
                    }}
                >
                    <h2 style={{ margin: 0, color: 'white' }}>Paused</h2>
                    <button ref={resume} className="lock" style={button}>
                        Continue
                    </button>
                    <button style={greyButton} onClick={() => setPage('settings')}>
                        Settings
                    </button>
                    <Help />
                </div>
                <div
                    style={{
                        ...panel,
                        width: 'min(300px, 90vw)',
                        display: page === 'settings' ? 'grid' : 'none',
                    }}
                >
                    <h2 style={{ margin: 0, color: 'white' }}>Settings</h2>
                    <NameInput value={name} onChange={changeName} />
                    <Slider
                        label="FOV"
                        text={`${settings.fov}°`}
                        min={60}
                        max={110}
                        step={1}
                        value={settings.fov}
                        onChange={(fov) => changeSettings({ fov })}
                    />
                    <Slider
                        label="Mouse speed"
                        text={`${Math.round(settings.mouse * 100)}%`}
                        min={0.2}
                        max={3}
                        step={0.05}
                        value={settings.mouse}
                        onChange={(mouse) => changeSettings({ mouse })}
                    />
                    <button
                        style={greyButton}
                        onClick={() => {
                            setName(name);
                            setPage('pause');
                        }}
                    >
                        Done
                    </button>
                </div>
            </Overlay>
        </>
    );
}
