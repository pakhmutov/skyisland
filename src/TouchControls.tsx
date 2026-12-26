import {
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
    type CSSProperties,
    type PointerEvent,
} from 'react';
import {
    isPlaying,
    releaseTouch,
    setAim,
    stopPlaying,
    subscribePlaying,
    touch,
    touchActions,
} from './input';

const RADIUS = 48; // ход джойстика
const DEAD = 0.15; // мелкое дрожание пальца не считаем
const SPRINT_AT = 1.5; // палец ушёл за край круга: бежим
const TAP_MOVE = 10; // сдвинулся меньше, чем на столько пикселей: это тап, а не поворот
const HOLD = 350; // держим столько мс: начинаем ломать
const BREAK_EVERY = 300;

const ICONS = ['🧍', '🧎', '🐛'];
const LABELS = ['Standing', 'Crouching', 'Crawling'];

const round: CSSProperties = {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: '50%',
    border: '2px solid rgba(255,255,255,0.5)',
    background: 'rgba(0,0,0,0.35)',
    color: 'white',
    font: 'bold 22px monospace',
    padding: 0,
    touchAction: 'none',
};

export function TouchControls() {
    const playing = useSyncExternalStore(subscribePlaying, isPlaying);
    useEffect(() => {
        // свернули браузер: ставим на паузу
        const onHide = () => {
            if (document.hidden) stopPlaying();
        };
        document.addEventListener('visibilitychange', onHide);
        return () => document.removeEventListener('visibilitychange', onHide);
    }, []);

    return playing ? <Controls /> : null;
}

function Controls() {
    const [pose, setPose] = useState(touch.pose);
    useEffect(() => releaseTouch, []);

    return (
        <div
            style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none' }}
            onContextMenu={(e) => e.preventDefault()}
        >
            <LookArea />
            <Joystick />
            <button
                aria-label="Jump"
                style={{
                    ...round,
                    width: 72,
                    height: 72,
                    right: 'calc(20px + env(safe-area-inset-right))',
                    bottom: 90,
                }}
                onPointerDown={() => {
                    touch.jump = true;
                    if (touch.pose === 2) {
                        touch.pose = 0;
                        setPose(0);
                    }
                }}
                onPointerUp={() => (touch.jump = false)}
                onPointerCancel={() => (touch.jump = false)}
            >
                ▲
            </button>
            <button
                aria-label={`${LABELS[pose]}, change pose`}
                style={{
                    ...round,
                    right: 'calc(104px + env(safe-area-inset-right))',
                    bottom: 84,
                }}
                onClick={() => {
                    touch.pose = (pose + 1) % ICONS.length;
                    setPose(touch.pose);
                }}
            >
                {ICONS[pose]}
            </button>
            <button
                aria-label="Pause"
                style={{
                    ...round,
                    width: 44,
                    height: 44,
                    top: 12,
                    right: 'calc(12px + env(safe-area-inset-right))',
                    font: 'bold 16px monospace',
                }}
                onClick={stopPlaying}
            >
                II
            </button>
        </div>
    );
}

// левая часть экрана: джойстик появляется там, где коснулся палец
function Joystick() {
    const [stick, setStick] = useState<{ x: number; y: number; dx: number; dy: number } | null>(
        null,
    );
    const finger = useRef(-1);

    const move = (e: PointerEvent) => {
        if (e.pointerId !== finger.current || !stick) return;
        const dx = (e.clientX - stick.x) / RADIUS;
        const dy = (e.clientY - stick.y) / RADIUS;
        const length = Math.hypot(dx, dy);
        const k = length > 1 ? 1 / length : 1;
        touch.x = length < DEAD ? 0 : dx * k;
        touch.y = length < DEAD ? 0 : -dy * k;
        touch.sprint = length > SPRINT_AT && touch.y > 0.5;
        setStick({ ...stick, dx: dx * k, dy: dy * k });
    };
    const end = (e: PointerEvent) => {
        if (e.pointerId !== finger.current) return;
        finger.current = -1;
        touch.x = touch.y = 0;
        touch.sprint = false;
        setStick(null);
    };

    return (
        <div
            data-testid="joystick"
            style={{
                position: 'absolute',
                left: 0,
                top: '25%',
                bottom: 0,
                width: '40%',
                touchAction: 'none',
            }}
            onPointerDown={(e) => {
                if (finger.current !== -1) return;
                finger.current = e.pointerId;
                e.currentTarget.setPointerCapture(e.pointerId);
                setStick({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
            }}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
        >
            <div
                style={{
                    position: stick ? 'fixed' : 'absolute',
                    left: stick ? stick.x - RADIUS : 'calc(28px + env(safe-area-inset-left))',
                    top: stick ? stick.y - RADIUS : undefined,
                    bottom: stick ? undefined : 90,
                    width: RADIUS * 2,
                    height: RADIUS * 2,
                    boxSizing: 'border-box',
                    borderRadius: '50%',
                    border: '2px solid rgba(255,255,255,0.45)',
                    background: 'rgba(0,0,0,0.25)',
                    pointerEvents: 'none',
                }}
            >
                <div
                    style={{
                        position: 'absolute',
                        left: '50%',
                        top: '50%',
                        width: 40,
                        height: 40,
                        margin: -20,
                        borderRadius: '50%',
                        background: 'rgba(255,255,255,0.6)',
                        transform: `translate(${(stick?.dx ?? 0) * RADIUS}px, ${(stick?.dy ?? 0) * RADIUS}px)`,
                    }}
                />
            </div>
        </div>
    );
}

// весь экран под кнопками: водим пальцем, тапаем, держим
function LookArea() {
    const finger = useRef({ id: -1, x: 0, y: 0, moved: 0, breaking: false });
    const timer = useRef(0);

    const stop = () => {
        clearTimeout(timer.current);
        setAim(null);
        finger.current.id = -1;
    };
    useEffect(() => () => clearTimeout(timer.current), []);

    const breakBlock = () => {
        const f = finger.current;
        f.breaking = true;
        setAim({ x: f.x, y: f.y });
        touchActions.push({ kind: 'break', x: f.x, y: f.y });
        timer.current = window.setTimeout(breakBlock, BREAK_EVERY);
    };

    return (
        <div
            data-testid="look"
            style={{ position: 'absolute', inset: 0, touchAction: 'none' }}
            onPointerDown={(e) => {
                if (finger.current.id !== -1) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                finger.current = {
                    id: e.pointerId,
                    x: e.clientX,
                    y: e.clientY,
                    moved: 0,
                    breaking: false,
                };
                setAim({ x: e.clientX, y: e.clientY });
                timer.current = window.setTimeout(breakBlock, HOLD);
            }}
            onPointerMove={(e) => {
                const f = finger.current;
                if (e.pointerId !== f.id) return;
                const dx = e.clientX - f.x,
                    dy = e.clientY - f.y;
                f.x = e.clientX;
                f.y = e.clientY;
                f.moved += Math.hypot(dx, dy);
                touch.lookX += dx;
                touch.lookY += dy;
                if (f.breaking) setAim({ x: f.x, y: f.y });
                else if (f.moved > TAP_MOVE) {
                    // это поворот камеры, ломать уже не начнём
                    clearTimeout(timer.current);
                    setAim(null);
                }
            }}
            onPointerUp={(e) => {
                const f = finger.current;
                if (e.pointerId !== f.id) return;
                if (!f.breaking && f.moved <= TAP_MOVE)
                    touchActions.push({ kind: 'use', x: f.x, y: f.y });
                stop();
            }}
            onPointerCancel={(e) => {
                if (e.pointerId === finger.current.id) stop();
            }}
        />
    );
}
