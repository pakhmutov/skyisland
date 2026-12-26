import { WebSocketServer, WebSocket } from 'ws';
import { randomUUID } from 'node:crypto';
// тот же генератор острова, что и у клиента
import { BLOCK_TYPES, POSES, W, key, resetWorld, setBlock, solid } from '../src/world';
import { ENERGY_MAX, refill } from '../src/rules';

const PORT = Number(process.env.PORT ?? 3001);
const TICK = 50; // рассылаем позиции 20 раз в секунду
const MAX_PLAYERS = 30;
const REACH = 8; // у клиента 6, тут с запасом на задержку сети
const PUSH_REACH = 4.5;
const PUSH_COOLDOWN = 400,
    SWING_COOLDOWN = 150; // мс
const RESET_EVERY = Number(process.env.RESET_MS ?? 60 * 60 * 1000); // откат мира раз в час
const LIMIT = 64; // дальше от центра строить нельзя

type Player = { x: number; y: number; z: number; ry: number; rx: number; pose: number };
type Edit = [x: number, y: number, z: number, type: number | null];

// игрок появляется здесь после первого сообщения о своей позиции
const players = new Map<string, Player>();
const names = new Map<string, string>();
const sockets = new Map<string, WebSocket>();
// чем мир отличается от исходного острова
const edits = new Map<string, Edit>();
// откат по часам, ровно в :00, поэтому перезапуск сервера таймер не сбивает
const nextReset = () => (Math.floor(Date.now() / RESET_EVERY) + 1) * RESET_EVERY;
let resetAt = nextReset();

const wss = new WebSocketServer({ port: PORT, maxPayload: 1024 });

function broadcast(msg: object) {
    const text = JSON.stringify(msg);
    for (const ws of wss.clients) if (ws.readyState === WebSocket.OPEN) ws.send(text);
}

wss.on('connection', (ws) => {
    if (wss.clients.size > MAX_PLAYERS) return ws.close(1013, 'server is full');

    // id выдаёт сервер, чтобы никто не мог притвориться другим
    const id = randomUUID();
    sockets.set(id, ws);
    const pushReady = cooldown(PUSH_COOLDOWN);
    const energy = { value: ENERGY_MAX, at: Date.now() };
    const swingReady = cooldown(SWING_COOLDOWN);
    ws.send(
        JSON.stringify({
            t: 'hello',
            id,
            now: Date.now(),
            resetAt,
            energy: ENERGY_MAX,
            edits: [...edits.values()],
        }),
    );

    ws.on('message', (raw) => {
        const m = parse(raw.toString());
        if (m?.t === 'move') onMove(id, m);
        if (m?.t === 'edit') {
            const now = Date.now();
            const left = refill(energy.value, (now - energy.at) / 1000);
            if (left >= 1 && onEdit(id, m)) {
                energy.value = left - 1;
                energy.at = now;
                ws.send(JSON.stringify({ t: 'energy', value: energy.value }));
            }
        }
        if (m?.t === 'swing' && swingReady()) broadcast({ t: 'swing', id });
        if (m?.t === 'push' && pushReady()) onPush(id, m.id);
        if (m?.t === 'name') onName(id, m.name);
    });
    ws.on('close', () => {
        players.delete(id);
        names.delete(id);
        sockets.delete(id);
    });
    ws.on('error', () => ws.terminate());
});

// true не чаще, чем раз в ms
function cooldown(ms: number) {
    let last = 0;
    return () => {
        const now = Date.now();
        if (now - last < ms) return false;
        last = now;
        return true;
    };
}

function parse(raw: string) {
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function onMove(id: string, { x, y, z, ry, rx, pose }: Player) {
    if ([x, y, z, ry, rx].every(Number.isFinite) && Number.isInteger(pose) && POSES[pose]) {
        players.set(id, { x, y, z, ry, rx, pose });
    }
}

// направление считает сервер, толкнуть можно только того, кто рядом
function onPush(from: string, to: unknown) {
    const a = players.get(from);
    const b = typeof to === 'string' && to !== from ? players.get(to) : undefined;
    if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > PUSH_REACH) return;

    let x = b.x - a.x,
        z = b.z - a.z;
    const length = Math.hypot(x, z);
    if (length < 0.01) {
        x = Math.sin(a.ry);
        z = Math.cos(a.ry);
    } else {
        x /= length;
        z /= length;
    }
    sockets.get(to as string)?.send(JSON.stringify({ t: 'push', x, z }));
}

function onName(id: string, name: unknown) {
    if (typeof name !== 'string') return;
    // выкидываем управляющие и невидимые символы, оставляем 16 знаков
    const clean = [...name.replace(/\p{C}/gu, '').trim()].slice(0, 16).join('') || 'Player';
    if (names.get(id) === clean) return;
    names.set(id, clean);
    broadcast({ t: 'names', names: Object.fromEntries(names) });
}

function onEdit(
    id: string,
    { x, y, z, type }: { x: number; y: number; z: number; type: number | null },
) {
    const player = players.get(id);
    if (!player || !isAllowed(player, x, y, z, type)) return false;

    const edit: Edit = [x, y, z, type];
    setBlock(...edit);
    edits.set(key(x, y, z), edit);
    broadcast({ t: 'block', edit });
    return true;
}

// клиенту не верим: все правила проверяем здесь
function isAllowed(p: Player, x: number, y: number, z: number, type: number | null) {
    if (![x, y, z].every((n) => Number.isInteger(n) && Math.abs(n) <= LIMIT)) return false;
    if (Math.hypot(x - p.x, y - (p.y + POSES[p.pose].eye), z - p.z) > REACH) return false;

    const taken = solid.has(key(x, y, z));
    if (type === null) return taken; // ломать можно только то, что есть

    if (!Number.isInteger(type) || !BLOCK_TYPES[type] || taken) return false;
    return ![...players.values()].some((other) => overlaps(other, x, y, z));
}

function overlaps(p: Player, x: number, y: number, z: number) {
    return (
        Math.abs(x - p.x) < 0.5 + W &&
        Math.abs(z - p.z) < 0.5 + W &&
        y + 0.5 > p.y &&
        y - 0.5 < p.y + POSES[p.pose].h
    );
}

setInterval(() => {
    if (Date.now() >= resetAt) {
        edits.clear();
        resetWorld();
        resetAt = nextReset();
        broadcast({ t: 'reset', resetAt });
    }
    broadcast({ t: 'state', players: Object.fromEntries(players) });
}, TICK);

console.log(`Sky Island server: ws://localhost:${PORT}`);
