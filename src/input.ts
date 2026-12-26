// Общее состояние ввода: одинаковое для мышки с клавиатурой и для пальцев.

// ?touch=1 в адресе включает телефонное управление на компе, удобно для проверки
export const isTouch =
    new URLSearchParams(location.search).get('touch') === '1' ||
    matchMedia('(pointer: coarse)').matches;

// iPhone не умеет открывать сайт на весь экран, только с домашнего экрана
export const needsHomeScreen =
    /iPhone|iPod/.test(navigator.userAgent) &&
    !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

// играем или открыто меню. На компе это захват мышки, на телефоне просто флаг
let playing = false;
const listeners = new Set<() => void>();
export const isPlaying = () => playing;
export const subscribePlaying = (fn: () => void) => {
    listeners.add(fn);
    return () => {
        listeners.delete(fn);
    };
};
function setPlaying(value: boolean) {
    if (playing === value) return;
    playing = value;
    listeners.forEach((fn) => fn());
}

if (!isTouch) {
    document.addEventListener('pointerlockchange', () =>
        setPlaying(document.pointerLockElement !== null),
    );
}

// на компе мышку захватит PointerLockControls по клику на кнопку
export function startPlaying() {
    if (!isTouch) return;
    setPlaying(true);
    void goFullscreen();
}

export function stopPlaying() {
    if (isTouch) setPlaying(false);
    else document.exitPointerLock();
}

// Android так умеет, iPhone нет: тогда просто играем в обычном окне
async function goFullscreen() {
    try {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        const orientation = screen.orientation as ScreenOrientation & {
            lock?: (o: string) => Promise<void>;
        };
        await orientation.lock?.('landscape');
    } catch {
        // не страшно
    }
}

// ---------- пальцы ----------
export const touch = {
    // джойстик от -1 до 1: x вправо, y вперёд
    x: 0,
    y: 0,
    sprint: false,
    jump: false,
    pose: 0, // стоим, присели, ползём
    // на сколько повернуть камеру, в пикселях. Player забирает и обнуляет
    lookX: 0,
    lookY: 0,
    // куда сейчас нажат палец, для рамки на блоке
    digging: false, // держим палец: ломаем блок под ним
    aim: null as { x: number; y: number } | null,
};

export const setAim = (aim: typeof touch.aim) => {
    touch.aim = aim;
};

export function releaseTouch() {
    Object.assign(touch, {
        x: 0,
        y: 0,
        sprint: false,
        jump: false,
        lookX: 0,
        lookY: 0,
        digging: false,
        aim: null,
    });
}

export const setDigging = (digging: boolean) => {
    touch.digging = digging;
};

// короткий тап: толкнуть игрока или поставить блок. Координаты на экране
export type TouchAction = { x: number; y: number };
export const touchActions: TouchAction[] = [];
