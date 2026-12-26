import {
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
    type CSSProperties,
    type ReactNode,
} from 'react';
import { getSession, isPlayingInOtherTab, join, loadName, setName, subscribe } from './net';
import { startAudio } from './sound';
import { isPlaying, isTouch, needsHomeScreen, startPlaying, subscribePlaying } from './input';
import { getInventory, subscribeInventory } from './inventory';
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
    gap: 12,
    width: 'min(420px, 90vw)',
    margin: 'auto',
    padding: '12px 0',
};
const small: CSSProperties = { ...panel, width: 'min(300px, 90vw)' };

const notice: CSSProperties = {
    margin: 0,
    padding: 12,
    fontWeight: 'bold',
    lineHeight: 1.4,
    color: '#2b1d00',
    background: '#ffc94d',
};

function Overlay({ show, children }: { show: boolean; children: ReactNode }) {
    return (
        <div
            style={{
                position: 'absolute',
                inset: 0,
                display: show ? 'flex' : 'none',
                overflowY: 'auto', // на телефоне меню может не влезть по высоте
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
        {isTouch ? (
            <>
                Left thumb: move, pull further to sprint
                <br />
                Swipe: look around · Tap: place or push
                <br />
                Hold: break blocks
                {needsHomeScreen && (
                    <>
                        <br />
                        Full screen: Share → Add to Home Screen
                    </>
                )}
            </>
        ) : (
            <>
                WASD move · Space jump · double W sprint
                <br />
                Shift crouch · C crawl
                <br />
                1–9 or wheel pick an item · E inventory
                <br />
                Hold left click: break · Left click: push
                <br />
                Right click: place
            </>
        )}
    </p>
);

// Кнопки с классом lock захватывают мышку, их слушает PointerLockControls.
// Он ищет их один раз при старте, поэтому меню прячем через display, а не убираем из дерева.
export function Menu() {
    const playing = useSyncExternalStore(subscribePlaying, isPlaying);
    const session = useSyncExternalStore(subscribe, getSession);
    const otherTab = useSyncExternalStore(subscribe, isPlayingInOtherTab);
    const [joined, setJoined] = useState(false); // уже заходил в игру, дальше показываем только паузу
    const [page, setPage] = useState<'pause' | 'settings'>('pause');
    const [name, changeName] = useState(loadName);
    const resume = useRef<HTMLButtonElement>(null);
    const settings = useSyncExternalStore(subscribeSettings, getSettings);

    useEffect(() => {
        let tries = 0;
        let timer = 0;
        const onChange = () => {
            tries = 0;
            setPage('pause');
            if (isPlaying()) setJoined(true);
        };
        // сразу после Escape Chrome около секунды не отдаёт мышку: пробуем ещё
        const onError = () => {
            if (tries++ < 5) timer = window.setTimeout(() => resume.current?.click(), 300);
        };
        const unsubscribe = subscribePlaying(onChange);
        document.addEventListener('pointerlockerror', onError);
        return () => {
            clearTimeout(timer);
            unsubscribe();
            document.removeEventListener('pointerlockerror', onError);
        };
    }, []);

    const enter = () => {
        startAudio();
        join();
        startPlaying();
    };
    const { open: inventoryOpen } = useSyncExternalStore(subscribeInventory, getInventory);
    // окно инвентаря тоже отпускает мышку, но это не пауза
    const paused = joined && !playing && !(inventoryOpen && session === 'playing');
    const title =
        session === 'elsewhere'
            ? 'The game is now open in another tab. Your character moved there.'
            : session === 'full'
              ? 'The island is full, try again in a minute'
              : '';

    return (
        <>
            {/* её нажимает инвентарь, когда закрывается */}
            <button id="relock" className="lock" hidden />
            <Overlay show={!joined}>
                <div style={panel}>
                    <h1
                        style={{
                            margin: 0,
                            fontSize: 38,
                            color: 'white',
                            textShadow: '3px 3px 0 #1b3a14',
                        }}
                    >
                        Sky Island
                    </h1>
                    <p style={{ margin: 0 }}>
                        Build with others, or hold the hill in the center to score
                    </p>
                    {otherTab && (
                        <p style={notice}>
                            You are already playing in another tab.
                            <br />
                            Play here and your character will move to this one.
                        </p>
                    )}
                    <NameInput value={name} onChange={changeName} />
                    <button
                        className="lock"
                        style={button}
                        onClick={() => {
                            setName(name);
                            enter();
                        }}
                    >
                        {otherTab ? 'Play here' : 'Play'}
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
                        display: page === 'pause' && session === 'playing' ? 'block' : 'none',
                    }}
                    onClick={enter}
                />
                <div style={{ ...small, display: page === 'pause' ? 'grid' : 'none' }}>
                    {session === 'playing' ? (
                        <h2 style={{ margin: 0, color: 'white' }}>Paused</h2>
                    ) : (
                        <p style={notice}>{title}</p>
                    )}
                    <button ref={resume} className="lock" style={button} onClick={enter}>
                        {session === 'elsewhere' ? 'Play here' : 'Continue'}
                    </button>
                    {session === 'playing' && (
                        <>
                            <button style={greyButton} onClick={() => setPage('settings')}>
                                Settings
                            </button>
                            <Help />
                        </>
                    )}
                </div>
                <div style={{ ...small, display: page === 'settings' ? 'grid' : 'none' }}>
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
                        label={isTouch ? 'Look speed' : 'Mouse speed'}
                        text={`${Math.round(settings.mouse * 100)}%`}
                        min={0.2}
                        max={3}
                        step={0.05}
                        value={settings.mouse}
                        onChange={(mouse) => changeSettings({ mouse })}
                    />
                    <Slider
                        label="Sound"
                        text={settings.volume ? `${Math.round(settings.volume * 100)}%` : 'off'}
                        min={0}
                        max={1}
                        step={0.05}
                        value={settings.volume}
                        onChange={(volume) => changeSettings({ volume })}
                    />
                    <label style={{ textAlign: 'left' }}>
                        <input
                            type="checkbox"
                            checked={settings.bob}
                            onChange={(e) => changeSettings({ bob: e.target.checked })}
                        />{' '}
                        View bobbing
                    </label>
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
