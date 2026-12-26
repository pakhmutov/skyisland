import { Vector3 } from 'three';

// dig: сколько секунд ломать. color: цвет крошек
export const BLOCK_TYPES = [
    { name: 'Grass', color: '#7a6a42', dig: 0.8 },
    { name: 'Dirt', color: '#8d6e63', dig: 0.7 },
    { name: 'Stone', color: '#9e9e9e', dig: 2.5 },
    { name: 'Wood', color: '#6a5135', dig: 1.6 },
    { name: 'Sand', color: '#e6d690', dig: 0.7 },
    { name: 'Leaves', color: '#46702f', dig: 0.4 },
    { name: 'Planks', color: '#b88f58', dig: 1.4 },
    { name: 'Cobblestone', color: '#8a8a8a', dig: 2.5 },
    { name: 'Bricks', color: '#a4523f', dig: 3 },
    { name: 'Stone bricks', color: '#7d7f84', dig: 3 },
    { name: 'Snow', color: '#eef4fa', dig: 0.6 },
    { name: 'White cloth', color: '#e4e4e0', dig: 0.8 },
    { name: 'Red cloth', color: '#b5332e', dig: 0.8 },
    { name: 'Orange cloth', color: '#e07b28', dig: 0.8 },
    { name: 'Yellow cloth', color: '#edc53a', dig: 0.8 },
    { name: 'Blue cloth', color: '#3a62b8', dig: 0.8 },
    { name: 'Purple cloth', color: '#7d3fa8', dig: 0.8 },
    { name: 'Black cloth', color: '#26262b', dig: 0.8 },
];
const GRASS = 0,
    DIRT = 1,
    STONE = 2,
    WOOD = 3,
    SAND = 4,
    LEAVES = 5,
    STONE_BRICKS = 9,
    YELLOW = 14;

// near: 27 бит, какие клетки вокруг заняты. По ним шейдер темнит углы
export type Block = { x: number; y: number; z: number; type: number; near: number };

export const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

// все блоки мира
export const solid = new Map<string, number>();
// только блоки с открытой стороной: их и рисуем
export const visible = new Map<string, Block>();

const SIDES = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
];

function refresh(x: number, y: number, z: number) {
    const k = key(x, y, z);
    const type = solid.get(k);
    // сквозь листву видно, поэтому блок за ней тоже рисуем
    const open = SIDES.some(([a, b, c]) => {
        const side = solid.get(key(x + a, y + b, z + c));
        return side === undefined || side === LEAVES;
    });
    if (type !== undefined && open) visible.set(k, { x, y, z, type, near: getNear(x, y, z) });
    else visible.delete(k);
}

function getNear(x: number, y: number, z: number) {
    let near = 0;
    for (let i = 0; i < 27; i++) {
        const dx = (i % 3) - 1,
            dy = (Math.floor(i / 3) % 3) - 1,
            dz = Math.floor(i / 9) - 1;
        if (solid.has(key(x + dx, y + dy, z + dz))) near |= 1 << i;
    }
    return near;
}

// type = null убирает блок
export function setBlock(x: number, y: number, z: number, type: number | null) {
    if (type === null) solid.delete(key(x, y, z));
    else solid.set(key(x, y, z), type);
    // соседи по углам тоже: у них меняется затенение
    for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) refresh(x + a, y + b, z + c);
}

// ---------- остров ----------
const R = 50;
const TREES = [
    [-20, 10],
    [15, -18],
    [-10, -22],
    [25, 14],
    [-28, -8],
    [4, 26],
    [0, -19],
];

// ---------- гора в центре ----------
export const HILL_TOP = 10; // высота верхних блоков площадки
export const HILL_SIZE = 2; // площадка 5 на 5: столько блоков от центра
const HILL_SAFE = 6; // ближе к центру ничего нельзя ломать и строить

export const isProtected = (x: number, z: number) =>
    Math.abs(x) <= HILL_SAFE && Math.abs(z) <= HILL_SAFE;

// верхний твёрдый блок в этой точке
export function groundAt(x: number, z: number) {
    for (let y = 40; y > -40; y--) if (solid.has(key(x, y, z))) return y;
    return 0;
}

// верх и низ острова в точке, null если там пустота
function column(x: number, z: number) {
    const a = Math.atan2(z, x);
    const edge = R * (0.85 + 0.08 * Math.sin(a * 3) + 0.05 * Math.sin(a * 7 + 1));
    const t = Math.hypot(x, z) / edge;
    if (t >= 1) return null;

    const inner = 1 - t * t; // 1 в центре, 0 на краю
    const hills = Math.sin(x / 9) * 2.5 + Math.cos(z / 11) * 2.5 + Math.sin((x + z) / 17) * 2;
    const rough = (Math.sin(x * 0.9) * Math.cos(z * 0.7) + 1) * 1.5;
    const top = Math.round(2 + hills * Math.min(1, inner * 2));
    const bottom = Math.round(top - 2 - inner * (18 + rough));
    return { top, bottom };
}

function generate() {
    for (let x = -R; x <= R; x++)
        for (let z = -R; z <= R; z++) {
            const c = column(x, z);
            if (!c) continue;
            const surface = c.top <= 0 ? SAND : GRASS;
            for (let y = c.bottom; y <= c.top; y++)
                solid.set(key(x, y, z), y === c.top ? surface : y > c.top - 3 ? DIRT : STONE);
        }

    for (const [x, z] of TREES) {
        const c = column(x, z);
        if (!c) continue;
        for (let dy = 3; dy <= 6; dy++) {
            const r = dy <= 4 ? 2 : 1;
            for (let dx = -r; dx <= r; dx++)
                for (let dz = -r; dz <= r; dz++) {
                    // без углов крона круглее, а сверху остаётся крестик
                    const corner = Math.abs(dx) === r && Math.abs(dz) === r;
                    if (corner && dy !== 5) continue;
                    solid.set(key(x + dx, c.top + dy, z + dz), LEAVES);
                }
        }
        for (let dy = 1; dy <= 4; dy++) solid.set(key(x, c.top + dy, z), WOOD);
    }

    // ступенчатая гора: каждый слой на блок шире верхнего, пока не упрётся в землю
    for (let y = HILL_TOP; y > -5; y--) {
        const half = HILL_SIZE + (HILL_TOP - y);
        for (let x = -half; x <= half; x++)
            for (let z = -half; z <= half; z++) {
                const gold = y === HILL_TOP && Math.max(Math.abs(x), Math.abs(z)) === 1;
                if (!solid.has(key(x, y, z))) solid.set(key(x, y, z), gold ? YELLOW : STONE_BRICKS);
            }
    }

    for (const k of solid.keys()) {
        const [x, y, z] = k.split(',').map(Number);
        refresh(x, y, z);
    }
}

// ---------- список для отрисовки ----------
let list: Block[] = [];
const listeners = new Set<() => void>();
export const getBlocks = () => list;
export const subscribeWorld = (fn: () => void) => {
    listeners.add(fn);
    return () => {
        listeners.delete(fn);
    };
};

// вызываем после изменений, чтобы Chunk перерисовался
export function commitWorld() {
    list = [...visible.values()];
    listeners.forEach((fn) => fn());
}

// вернуть остров к исходному виду
export function resetWorld() {
    solid.clear();
    visible.clear();
    generate();
}

resetWorld();
commitWorld();

// ---------- игрок ----------
export const W = 0.3;
export const STAND = 0,
    CROUCH = 1,
    CRAWL = 2;
// рост, высота глаз и скорость в каждой позе
export const POSES = [
    { h: 1.8, eye: 1.6, speed: 5 },
    { h: 1.5, eye: 1.3, speed: 2 },
    { h: 0.8, eye: 0.6, speed: 1.6 },
];
export const playerPos = new Vector3();
export const playerBody = { pose: STAND, item: 0 }; // item: что в руке, см. rules.ts

export function overlapsPlayer(x: number, y: number, z: number) {
    const p = playerPos;
    const { h } = POSES[playerBody.pose];
    return (
        x + 0.5 > p.x - W &&
        x - 0.5 < p.x + W &&
        y + 0.5 > p.y &&
        y - 0.5 < p.y + h &&
        z + 0.5 > p.z - W &&
        z - 0.5 < p.z + W
    );
}

const E = 0.001;

export function collides(p: Vector3, h: number) {
    for (let x = Math.round(p.x - W + E); x <= Math.round(p.x + W - E); x++)
        for (let y = Math.round(p.y + E); y <= Math.round(p.y + h - E); y++)
            for (let z = Math.round(p.z - W + E); z <= Math.round(p.z + W - E); z++)
                if (solid.has(key(x, y, z))) return true;
    return false;
}

// ---------- прицел ----------
export type Hit = {
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    dist: number;
};

// идём по лучу из клетки в клетку до первого блока. n это сторона, в которую попали
export function pickBlock(from: Vector3, dir: Vector3, reach: number): Hit | null {
    let x = Math.round(from.x),
        y = Math.round(from.y),
        z = Math.round(from.z);
    const sx = Math.sign(dir.x),
        sy = Math.sign(dir.y),
        sz = Math.sign(dir.z);
    // длина луча между границами клеток и до ближайшей границы, по каждой оси
    const stepX = Math.abs(1 / dir.x),
        stepY = Math.abs(1 / dir.y),
        stepZ = Math.abs(1 / dir.z);
    let tx = sx ? (x + sx * 0.5 - from.x) / dir.x : Infinity;
    let ty = sy ? (y + sy * 0.5 - from.y) / dir.y : Infinity;
    let tz = sz ? (z + sz * 0.5 - from.z) / dir.z : Infinity;

    while (Math.min(tx, ty, tz) <= reach) {
        const dist = Math.min(tx, ty, tz);
        let nx = 0,
            ny = 0,
            nz = 0;
        if (tx <= ty && tx <= tz) {
            x += sx;
            tx += stepX;
            nx = -sx;
        } else if (ty <= tz) {
            y += sy;
            ty += stepY;
            ny = -sy;
        } else {
            z += sz;
            tz += stepZ;
            nz = -sz;
        }
        if (solid.has(key(x, y, z))) return { x, y, z, nx, ny, nz, dist };
    }
    return null;
}
