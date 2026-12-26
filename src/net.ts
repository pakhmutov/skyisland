import { stopPlaying } from './input';
import { commitWorld, key, resetWorld, setBlock, solid } from './world';

export type Remote = {
    x: number;
    y: number;
    z: number;
    ry: number;
    rx: number;
    pose: number;
    item: number;
};
type Edit = [x: number, y: number, z: number, type: number | null];

// при разработке сервер отдельно на 3001, в проде игра и вебсокеты на одном адресе
const URL = import.meta.env.DEV
    ? `ws://${location.hostname}:3001/ws`
    : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

// свежие позиции других игроков, читаем их каждый кадр
export const remotes = new Map<string, Remote>();

// когда кто последний раз махнул рукой, для анимации
export const swings = new Map<string, number>();
// толчок, который прилетел нам, его заберёт Player
let push: { x: number; z: number; power: number } | null = null;
export function takePush() {
    const p = push;
    push = null;
    return p;
}

// когда остров откатится, в миллисекундах по часам сервера
let resetAt = 0;
export const getResetAt = () => resetAt;

// тик сервера, 20 раз в секунду. Приходит даже в скрытую вкладку, где браузер не рисует кадры
const tickListeners = new Set<() => void>();
export const onTick = (fn: () => void) => {
    tickListeners.add(fn);
    return () => {
        tickListeners.delete(fn);
    };
};

// в игре ли мы: menu ещё не нажали Play, elsewhere персонажа забрала другая вкладка
export type Session = 'menu' | 'playing' | 'elsewhere' | 'full';
let session: Session = 'menu';

// вкладки одного браузера переговариваются напрямую, чтобы меню сразу сказало, что игра уже открыта
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('sky-island');
let playingInOtherTab = false;
export const isPlayingInOtherTab = () => playingInOtherTab;
if (tabs) {
    tabs.onmessage = (e) => {
        if (e.data === 'who' && session === 'playing') tabs.postMessage('playing');
        if (e.data === 'playing' || e.data === 'left') {
            playingInOtherTab = e.data === 'playing';
            listeners.forEach((fn) => fn());
        }
    };
    tabs.postMessage('who');
    window.addEventListener('pagehide', () => {
        if (session === 'playing') tabs.postMessage('left');
    });
}
export const getSession = () => session;
function setSession(value: Session) {
    session = value;
    if (value === 'playing') {
        playingInOtherTab = false;
        tabs?.postMessage('playing');
    }
    listeners.forEach((fn) => fn());
}

// где стоял наш персонаж, если забрали его из другой вкладки. Player прочитает один раз
let spawn: { x: number; y: number; z: number } | null = null;
export function takeSpawn() {
    const s = spawn;
    spawn = null;
    return s;
}

// секретный ключ браузера: по нему сервер понимает, что две вкладки это один человек
let browserKey = '';
function getKey() {
    if (browserKey) return browserKey;
    try {
        browserKey = localStorage.getItem('key') ?? '';
    } catch {
        // приватное окно: ключ проживёт до перезагрузки
    }
    if (!browserKey) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        browserKey = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
        try {
            localStorage.setItem('key', browserKey);
        } catch {
            // то же самое
        }
    }
    return browserKey;
}

// блок сломали: Particles рассыпает крошки
type BreakListener = (x: number, y: number, z: number, type: number) => void;
const breakListeners = new Set<BreakListener>();
export const onBreak = (fn: BreakListener) => {
    breakListeners.add(fn);
    return () => {
        breakListeners.delete(fn);
    };
};

// какие блоки сейчас ломают другие игроки и с какого момента
export const digs = new Map<string, { x: number; y: number; z: number; at: number }>();

// король горы: кто сейчас держит, дерутся ли и сколько у кого очков, лучшие сверху
export type Score = { id: string; name: string; score: number };
type HillState = { king: string | null; fight: boolean; scores: Score[] };
let hill: HillState = { king: null, fight: false, scores: [] };
let winner: Omit<Score, 'id'> | null = null;
const hillListeners = new Set<() => void>();
export const getHill = () => hill;
export const getWinner = () => winner;
export const getMyId = () => myId;
export const subscribeHill = (fn: () => void) => {
    hillListeners.add(fn);
    return () => {
        hillListeners.delete(fn);
    };
};

// сырые сообщения сервера, нужны звукам
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MessageListener = (m: any) => void;
const messageListeners = new Set<MessageListener>();
export const onMessage = (fn: MessageListener) => {
    messageListeners.add(fn);
    return () => {
        messageListeners.delete(fn);
    };
};

let socket: WebSocket | null = null;
let myId = '';

// время сервера в секундах: по нему у всех одинаковые день и ночь
let clockShift = 0;
export const serverNow = () => (Date.now() + clockShift) / 1000;

// кто в игре: React перерисуется, только когда кто-то зашёл, вышел или сменил ник
type Member = { id: string; name: string };
let names: Record<string, string> = {};
let roster: Member[] = [];
const listeners = new Set<() => void>();
export const getRoster = () => roster;
export const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
        listeners.delete(fn);
    };
};

function applyState(players: Record<string, Remote>) {
    remotes.clear();
    for (const [id, p] of Object.entries(players)) if (id !== myId) remotes.set(id, p);

    updateRoster();
}

function updateRoster() {
    const next = [...remotes.keys()].map((id) => ({ id, name: names[id] ?? 'Player' }));
    if (JSON.stringify(next) === JSON.stringify(roster)) return;
    roster = next;
    listeners.forEach((fn) => fn());
}

// возвращает функцию, которая закрывает соединение
export function connect() {
    let stopped = false;
    let timer = 0;

    const open = () => {
        const ws = new WebSocket(URL);
        socket = ws;
        ws.onmessage = (e) => {
            if (socket !== ws) return;
            const m = JSON.parse(e.data);
            messageListeners.forEach((fn) => fn(m));
            if (m.t === 'hello') {
                myId = m.id;
                clockShift = m.now - Date.now();
                resetAt = m.resetAt;
                names = m.names;
                // сервер перезапустился, пока мы играли: заходим обратно
                if (session === 'playing') sendJoin();
                // чистый остров + всё, что на нём уже успели изменить
                resetWorld();
                for (const edit of m.edits as Edit[]) setBlock(...edit);
                commitWorld();
            }
            if (m.t === 'block') {
                const [x, y, z, type] = m.edit as Edit;
                const old = solid.get(key(x, y, z));
                if (type === null && old !== undefined)
                    breakListeners.forEach((fn) => fn(x, y, z, old));
                setBlock(x, y, z, type);
                commitWorld();
            }
            if (m.t === 'hill') {
                hill = { king: m.king, fight: m.fight, scores: m.scores };
                hillListeners.forEach((fn) => fn());
            }
            if (m.t === 'reset') {
                winner = m.winner;
                hillListeners.forEach((fn) => fn());
                resetAt = m.resetAt;
                resetWorld();
                commitWorld();
            }
            if (m.t === 'dig' && m.id !== myId)
                digs.set(m.id, { x: m.x, y: m.y, z: m.z, at: performance.now() });
            if (m.t === 'undig') digs.delete(m.id);
            if (m.t === 'swing') swings.set(m.id, performance.now());
            if (m.t === 'push') push = { x: m.x, z: m.z, power: m.power };
            if (m.t === 'joined') spawn = m.at;
            if (m.t === 'elsewhere' || m.t === 'full') {
                setSession(m.t);
                stopPlaying();
            }
            if (m.t === 'names') {
                names = m.names;
                updateRoster();
            }
            if (m.t === 'state') {
                applyState(m.players);
                tickListeners.forEach((fn) => fn());
            }
        };
        ws.onclose = () => {
            if (stopped) return;
            applyState({});
            timer = window.setTimeout(open, 1000); // сервер упал: пробуем снова
        };
    };
    open();

    return () => {
        stopped = true;
        clearTimeout(timer);
        socket?.close();
    };
}

function send(msg: object) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
}

const sendJoin = () => send({ t: 'join', key: getKey(), name: loadName() });

// персонаж появляется на острове только после этого
export function join() {
    if (session === 'playing') return;
    setSession('playing');
    sendJoin();
}

export const sendMove = (p: Remote) => {
    if (session === 'playing') send({ t: 'move', ...p });
};

// type = null: сломать блок
export const sendEdit = (x: number, y: number, z: number, type: number | null) =>
    send({ t: 'edit', x, y, z, type });

export const sendSwing = () => send({ t: 'swing' });
// начали ломать блок: сервер засекает время
export const sendDig = (x: number, y: number, z: number) => send({ t: 'dig', x, y, z });
// отпустили кнопку или отвели прицел
export const sendUndig = () => send({ t: 'undig' });
export const sendPush = (id: string) => send({ t: 'push', id });

// ник помним в браузере, чтобы не вводить каждый раз
export function loadName() {
    try {
        return localStorage.getItem('name') ?? '';
    } catch {
        return '';
    }
}

export function setName(name: string) {
    try {
        localStorage.setItem('name', name);
    } catch {
        // приватное окно: просто не запомним
    }
    send({ t: 'name', name });
}
