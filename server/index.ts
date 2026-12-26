import { WebSocketServer, WebSocket } from 'ws';
import { randomUUID } from 'node:crypto';
// тот же генератор острова, что и у клиента
import { BLOCK_TYPES, H, W, key, setBlock, solid } from '../src/world';

const PORT = Number(process.env.PORT ?? 3001);
const TICK = 50; // рассылаем позиции 20 раз в секунду
const MAX_PLAYERS = 30;
const EYE = 1.6;
const REACH = 8; // у клиента 6, тут с запасом на задержку сети
const LIMIT = 64; // дальше от центра строить нельзя

type Player = { x: number; y: number; z: number; ry: number; rx: number };
type Edit = [x: number, y: number, z: number, type: number | null];

// игрок появляется здесь после первого сообщения о своей позиции
const players = new Map<string, Player>();
const names = new Map<string, string>();
// чем мир отличается от исходного острова
const edits = new Map<string, Edit>();

const wss = new WebSocketServer({ port: PORT, maxPayload: 1024 });

function broadcast(msg: object) {
    const text = JSON.stringify(msg);
    for (const ws of wss.clients) if (ws.readyState === WebSocket.OPEN) ws.send(text);
}

wss.on('connection', (ws) => {
    if (wss.clients.size > MAX_PLAYERS) return ws.close(1013, 'server is full');

    // id выдаёт сервер, чтобы никто не мог притвориться другим
    const id = randomUUID();
    ws.send(JSON.stringify({ t: 'hello', id, now: Date.now(), edits: [...edits.values()] }));

    ws.on('message', (raw) => {
        const m = parse(raw.toString());
        if (m?.t === 'move') onMove(id, m);
        if (m?.t === 'edit') onEdit(id, m);
        if (m?.t === 'name') onName(id, m.name);
    });
    ws.on('close', () => {
        players.delete(id);
        names.delete(id);
    });
    ws.on('error', () => ws.terminate());
});

function parse(raw: string) {
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function onMove(id: string, { x, y, z, ry, rx }: Player) {
    if ([x, y, z, ry, rx].every(Number.isFinite)) players.set(id, { x, y, z, ry, rx });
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
    if (!player || !isAllowed(player, x, y, z, type)) return;

    const edit: Edit = [x, y, z, type];
    setBlock(...edit);
    edits.set(key(x, y, z), edit);
    broadcast({ t: 'block', edit });
}

// клиенту не верим: все правила проверяем здесь
function isAllowed(p: Player, x: number, y: number, z: number, type: number | null) {
    if (![x, y, z].every((n) => Number.isInteger(n) && Math.abs(n) <= LIMIT)) return false;
    if (Math.hypot(x - p.x, y - (p.y + EYE), z - p.z) > REACH) return false;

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
        y - 0.5 < p.y + H
    );
}

setInterval(() => broadcast({ t: 'state', players: Object.fromEntries(players) }), TICK);

console.log(`Sky Island server: ws://localhost:${PORT}`);
