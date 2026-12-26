import { WebSocketServer, WebSocket } from 'ws';
import sirv from 'sirv';
import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
// тот же генератор острова, что и у клиента
import {
    BLOCK_TYPES,
    HILL_SIZE,
    HILL_TOP,
    POSES,
    W,
    isProtected,
    key,
    resetWorld,
    setBlock,
    solid,
} from '../src/world';
import { Bot } from './bots';
import { EMPTY, PLACE_EVERY, STICK, pushOf } from '../src/rules';

const PORT = Number(process.env.PORT ?? 3001);
const TICK = 50; // рассылаем позиции 20 раз в секунду
const MAX_PLAYERS = 30;
const MAX_PER_IP = 5; // персонажей. Один на человека мало: под одним адресом может сидеть целый офис
const MAX_SOCKETS = 200,
    MAX_SOCKETS_PER_IP = 15; // вместе с теми, кто просто открыл меню
const MAX_MESSAGES = 120; // сообщений в секунду, обычный клиент шлёт около 20
const REACH = 8; // у клиента 6, тут с запасом на задержку сети
const PUSH_REACH = 4.5;
const SWING_COOLDOWN = 150; // мс
const LAG = 150; // мс: на столько клиент может поспешить из-за скачков сети
const RESET_EVERY = Number(process.env.RESET_MS ?? 60 * 60 * 1000); // откат мира раз в час
const LIVELY = 3; // если людей меньше, добираем до этого числа ботами
const LIMIT = 64; // дальше от центра строить нельзя

type Player = {
    x: number;
    y: number;
    z: number;
    ry: number;
    rx: number;
    pose: number;
    item: number;
};
type Edit = [x: number, y: number, z: number, type: number | null];

// ключ браузера -> кто им сейчас играет. Один браузер, один персонаж
type Session = { id: string; leave: () => void; ws: WebSocket };
const sessions = new Map<string, Session>();
// игрок появляется здесь после Play и первого сообщения о своей позиции
const players = new Map<string, Player>();
const names = new Map<string, string>();
const sockets = new Map<string, WebSocket>();
// боты лежат и в players, поэтому для остальных они обычные игроки
const bots = new Map<string, Bot>();
// очки за гору. Ключ это браузер, а не подключение: перезашёл и продолжил
const scores = new Map<string, { id: string; name: string; score: number }>();
const hill = { king: null as string | null, fight: false };
// чем мир отличается от исходного острова
const edits = new Map<string, Edit>();
// откат по часам, ровно в :00, поэтому перезапуск сервера таймер не сбивает
const nextReset = () => (Math.floor(Date.now() / RESET_EVERY) + 1) * RESET_EVERY;
let resetAt = nextReset();

// сколько подключений и персонажей с одного IP
type Guest = { online: number; playing: number };
const guests = new Map<string, Guest>();

// в проде этот же процесс отдаёт собранную игру из dist
const files = process.env.NODE_ENV === 'production' ? sirv('dist', { gzip: true }) : null;
const http = createServer((req, res) => {
    const notFound = () => {
        res.statusCode = 404;
        res.end('Not found');
    };
    if (files) files(req, res, notFound);
    else notFound();
});
const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 1024 });

// за прокси настоящий адрес приходит в заголовке. Верим ему, только если сами включили TRUST_PROXY
function getIp(req: IncomingMessage) {
    if (process.env.TRUST_PROXY === '1') {
        const cloudflare = req.headers['cf-connecting-ip'];
        if (typeof cloudflare === 'string') return cloudflare;
        const last = req.headers['x-forwarded-for']?.toString().split(',').at(-1)?.trim();
        if (last) return last;
    }
    return req.socket.remoteAddress ?? 'unknown';
}

function broadcast(msg: object) {
    const text = JSON.stringify(msg);
    for (const ws of wss.clients) if (ws.readyState === WebSocket.OPEN) ws.send(text);
}

wss.on('connection', (ws, req) => {
    ws.on('error', () => ws.terminate());

    const ip = getIp(req);
    const guest = guests.get(ip) ?? { online: 0, playing: 0 };
    if (wss.clients.size > MAX_SOCKETS || guest.online >= MAX_SOCKETS_PER_IP)
        return ws.close(1013, 'server is full');
    guests.set(ip, guest);
    guest.online++;

    // id выдаёт сервер, чтобы никто не мог притвориться другим
    const id = randomUUID();
    const swingReady = cooldown(SWING_COOLDOWN);
    let lastPush = 0,
        lastPlace = 0;
    let dig = { key: '', at: 0 }; // какой блок ломает и с какого момента
    ws.send(
        JSON.stringify({
            t: 'hello',
            id,
            now: Date.now(),
            resetAt,
            names: Object.fromEntries(names),
            edits: [...edits.values()],
        }),
    );
    ws.send(JSON.stringify({ t: 'hill', ...hill, scores: topScores() }));

    // пока null, человек сидит в меню: видит остров, но сделать ничего не может
    let sessionKey: string | null = null;

    const leave = () => {
        if (sessionKey === null) return;
        sessions.delete(sessionKey);
        sessionKey = null;
        guest.playing--;
        broadcast({ t: 'undig', id });
        players.delete(id);
        names.delete(id);
        sockets.delete(id);
        updateBots();
    };

    const join = (browserKey: unknown, name: unknown) => {
        if (sessionKey !== null) return;
        if (typeof browserKey !== 'string' || !/^[0-9a-f]{32}$/.test(browserKey)) return;

        // этим браузером уже играют в другой вкладке: забираем персонажа вместе с местом
        const old = sessions.get(browserKey);
        const at = (old && players.get(old.id)) ?? null;
        if (old) {
            old.leave();
            old.ws.send(JSON.stringify({ t: 'elsewhere' }));
        }
        if (sessions.size >= MAX_PLAYERS || guest.playing >= MAX_PER_IP)
            return ws.send(JSON.stringify({ t: 'full' }));

        sessionKey = browserKey;
        guest.playing++;
        sessions.set(browserKey, { id, leave, ws });
        sockets.set(id, ws);
        ws.send(JSON.stringify({ t: 'joined', at }));
        onName(id, typeof name === 'string' ? name : '');
        const saved = scores.get(browserKey);
        if (saved) saved.id = id;
        updateBots();
    };

    // живой ли клиент: раз в 30 секунд ждём ответ на ping
    let alive = true;
    ws.on('pong', () => {
        alive = true;
    });
    const heartbeat = setInterval(() => {
        if (!alive) return ws.terminate();
        alive = false;
        ws.ping();
    }, 30_000);

    let messages = 0;
    const counter = setInterval(() => {
        messages = 0;
    }, 1000);

    ws.on('message', (raw) => {
        if (++messages > MAX_MESSAGES) return ws.terminate();
        const m = parse(raw.toString());
        if (m?.t === 'join') join(m.key, m.name);
        if (sessionKey === null) return;
        if (m?.t === 'move') onMove(id, m);
        if (m?.t === 'edit') {
            const now = Date.now();
            if (m.type === null) {
                // ломать надо честно: столько секунд, сколько положено этому блоку
                const k = key(m.x, m.y, m.z);
                const type = solid.get(k);
                if (type === undefined || dig.key !== k) return;
                if (now - dig.at < BLOCK_TYPES[type].dig * 1000 - LAG) return;
                if (onEdit(id, m)) dig = { key: '', at: 0 };
            } else if (now - lastPlace >= PLACE_EVERY - LAG && onEdit(id, m)) {
                // следующий срок считаем от положенного времени, чтобы запас LAG нельзя было копить
                lastPlace = Math.max(now, lastPlace + PLACE_EVERY);
            }
        }
        if (m?.t === 'swing' && swingReady()) broadcast({ t: 'swing', id });
        if (m?.t === 'dig') {
            const player = players.get(id);
            if (!player || !isAllowed(player, m.x, m.y, m.z, null)) return;
            dig = { key: key(m.x, m.y, m.z), at: Date.now() };
            broadcast({ t: 'dig', id, x: m.x, y: m.y, z: m.z }); // остальные увидят трещины
        }
        if (m?.t === 'undig' && dig.key) {
            dig = { key: '', at: 0 };
            broadcast({ t: 'undig', id });
        }
        if (m?.t === 'push') {
            const { power, every } = pushOf(players.get(id)?.item ?? EMPTY);
            if (Date.now() - lastPush >= every && onPush(id, m.id, power)) lastPush = Date.now();
        }
        if (m?.t === 'name') onName(id, m.name);
    });
    ws.on('close', () => {
        clearInterval(heartbeat);
        clearInterval(counter);
        guest.online--;
        leave();
    });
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

function onMove(id: string, { x, y, z, ry, rx, pose, item }: Player) {
    if ([x, y, z, ry, rx].every(Number.isFinite) && Number.isInteger(pose) && POSES[pose]) {
        players.set(id, { x, y, z, ry, rx, pose, item: isItem(item) ? item : EMPTY });
    }
}

const isItem = (item: unknown) =>
    item === EMPTY || item === STICK || (Number.isInteger(item) && !!BLOCK_TYPES[item as number]);

// направление считает сервер, толкнуть можно только того, кто рядом
function onPush(from: string, to: unknown, power: number) {
    const a = players.get(from);
    const b = typeof to === 'string' && to !== from ? players.get(to) : undefined;
    if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > PUSH_REACH) return false;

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
    broadcast({ t: 'hit', id: to, power }); // чтобы удар услышали все рядом
    bots.get(to as string)?.push(x, z, power);
    sockets.get(to as string)?.send(JSON.stringify({ t: 'push', x, z, power }));
    return true;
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

    if (isProtected(x, z)) return false; // гора одна на всех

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

// ---------- боты ----------
// пустой остров ботами не греем, а с приходом людей лишние уходят
function updateBots() {
    const need = sessions.size === 0 ? 0 : Math.max(0, LIVELY - sessions.size);
    if (bots.size === need) return;
    while (bots.size < need) {
        const bot = new Bot([...bots.values()].map((b) => b.name));
        bots.set(bot.id, bot);
        players.set(bot.id, bot.state);
        names.set(bot.id, bot.name);
    }
    while (bots.size > need) {
        const id = [...bots.keys()].at(-1)!;
        bots.delete(id);
        players.delete(id);
        names.delete(id);
        scores.delete(id);
    }
    broadcast({ t: 'names', names: Object.fromEntries(names) });
}

function moveBots(dt: number) {
    for (const bot of bots.values()) {
        const targets = [...players].map(([id, p]) => ({ id, x: p.x, y: p.y, z: p.z }));
        const victim = bot.step(dt, targets);
        players.set(bot.id, bot.state);
        if (victim) {
            broadcast({ t: 'swing', id: bot.id });
            onPush(bot.id, victim, pushOf(STICK).power);
        }
    }
}

// ---------- король горы ----------
function updateHill(dt: number) {
    const edge = HILL_SIZE + 0.5 + W;
    const top = HILL_TOP + 0.5;
    const on = [...players].filter(
        ([, p]) => Math.abs(p.x) < edge && Math.abs(p.z) < edge && p.y > top - 0.1 && p.y < top + 2,
    );
    hill.fight = on.length > 1;
    hill.king = on.length === 1 ? on[0][0] : null;
    if (hill.king === null) return;

    const id = hill.king;
    const owner = [...sessions].find(([, s]) => s.id === id)?.[0] ?? id;
    const entry = scores.get(owner) ?? { id, name: '', score: 0 };
    entry.name = names.get(id) ?? 'Player';
    entry.score += dt;
    scores.set(owner, entry);
}
const topScores = () =>
    [...scores.values()]
        .sort((a, b) => b.score - a.score)
        .map((s) => ({ ...s, score: Math.floor(s.score) }));

let last = Date.now();
let hillSent = '';
setInterval(() => {
    // таймеры неточные, поэтому считаем, сколько времени прошло на самом деле
    const now = Date.now();
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    if (now >= resetAt) {
        const [best] = topScores();
        edits.clear();
        scores.clear();
        resetWorld();
        resetAt = nextReset();
        broadcast({ t: 'reset', resetAt, winner: best ?? null });
        for (const [ip, guest] of guests) if (guest.online === 0) guests.delete(ip);
    }

    moveBots(dt);
    updateHill(dt);
    broadcast({ t: 'state', players: Object.fromEntries(players) });
    // очки целые, так что это уходит не чаще раза в секунду или когда на горе сменился хозяин
    const text = JSON.stringify({ t: 'hill', ...hill, scores: topScores() });
    if (text !== hillSent) broadcast(JSON.parse(text));
    hillSent = text;
}, TICK);

http.listen(PORT, () => console.log(`Sky Island server on port ${PORT}`));

// docker stop: закрываемся сразу, а не ждём 10 секунд
process.on('SIGTERM', () => process.exit(0));
