import { isTouch } from './input';
import { BLOCK_TYPES } from './world';
import {
    BoxGeometry,
    BufferAttribute,
    CanvasTexture,
    DataArrayTexture,
    MeshBasicMaterial,
    MeshLambertMaterial,
    NearestFilter,
    NearestMipmapLinearFilter,
    RepeatWrapping,
    SRGBColorSpace,
} from 'three';

const S = 16; // пикселей в стороне блока
// y = 0 это верх картинки. Цвет вида #rrggbb00 это дырка
type Pixel = (x: number, y: number) => string;

// случайность с зерном: текстуры у всех одинаковые
let seed = 7;
function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
}

// таблица случайных чисел 16x16, свёрнутая по краям, чтобы не было швов
function noise(stretchX = 1, stretchY = 1) {
    const cells = Array.from({ length: S * S }, rand);
    return (x: number, y: number) =>
        cells[(Math.floor(y / stretchY) % S) * S + (Math.floor(x / stretchX) % S)];
}
const pick = (colors: string[], n: number) =>
    colors[Math.min(colors.length - 1, Math.floor(n * colors.length))];

const GRASS = ['#4f9a3a', '#5aa843', '#63b54a', '#6cbf52', '#5aa843'];
const DIRT = ['#6f4c33', '#7d573b', '#8a6243', '#96704f', '#7d573b'];
const STONE = ['#757575', '#808080', '#8a8a8a', '#808080'];
const SAND = ['#d9c98d', '#e0d199', '#e7daa6', '#e0d199'];
const LEAVES = ['#38602a', '#406b2f', '#487636', '#527f3d'];
const BARK = ['#4c3824', '#5b442c', '#6a5135', '#5b442c'];
const RINGS = ['#b08d57', '#9c7a48'];

function grassTop(): Pixel {
    const n = noise();
    return (x, y) => pick(GRASS, n(x, y));
}
function dirt(): Pixel {
    const n = noise();
    return (x, y) => pick(DIRT, n(x, y));
}
function grassSide(): Pixel {
    const n = noise(),
        base = dirt();
    const edge = Array.from({ length: S }, () => 3 + Math.floor(rand() * 3));
    return (x, y) =>
        y < edge[x] ? pick(GRASS, n(x, y) * (y === edge[x] - 1 ? 0.4 : 1)) : base(x, y);
}
function stone(): Pixel {
    const n = noise(4, 2),
        fine = noise();
    return (x, y) =>
        fine(x, y) > 0.94 ? '#6a6a6a' : pick(STONE, n(x, y) * 0.7 + fine(x, y) * 0.3);
}
function sand(): Pixel {
    const n = noise();
    return (x, y) => pick(SAND, n(x, y));
}
// мелкие листочки с просветами между ними
function leaves(): Pixel {
    const n = noise(),
        clump = noise(3, 3),
        gaps = noise();
    return (x, y) =>
        gaps(x, y) > 0.76 ? '#2a4a2000' : pick(LEAVES, n(x, y) * 0.6 + clump(x, y) * 0.4);
}
function logSide(): Pixel {
    const stripes = noise(1, 16),
        fine = noise(1, 3);
    return (x, y) => pick(BARK, stripes(x, y) * 0.6 + fine(x, y) * 0.4);
}
function logTop(): Pixel {
    const bark = logSide();
    return (x, y) => {
        const ring = Math.floor(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)));
        return ring === 7 ? bark(x, y) : RINGS[ring % 2];
    };
}

// доски: четыре ряда, стыки вразбежку
function planks(): Pixel {
    const n = noise(4, 1);
    const colors = ['#a67f4c', '#b08853', '#ba925b', '#b08853'];
    return (x, y) => {
        const row = Math.floor(y / 4);
        const joint = (row % 2 ? 11 : 3) === x;
        return y % 4 === 3 || joint ? '#7d5d36' : pick(colors, n(x, y));
    };
}
function brickWall(w: number, h: number, colors: string[], seam: string): Pixel {
    const n = noise(),
        tone = noise();
    return (x, y) => {
        const row = Math.floor(y / h);
        const sx = (x + (row % 2) * (w / 2)) % S;
        if (y % h === h - 1 || sx % w === w - 1) return seam;
        return pick(colors, tone(Math.floor(sx / w), row) * 0.6 + n(x, y) * 0.4);
    };
}
// булыжник: каждая точка красится по ближайшему камню, на границах шов
function cobble(): Pixel {
    const stones = Array.from({ length: 11 }, () => [rand() * S, rand() * S, rand()]);
    const n = noise();
    const away = (a: number, b: number) => Math.min(Math.abs(a - b), S - Math.abs(a - b));
    return (x, y) => {
        const near = stones
            .map(([sx, sy, tone]) => ({ d: Math.hypot(away(x, sx), away(y, sy)), tone }))
            .sort((a, b) => a.d - b.d);
        if (near[1].d - near[0].d < 0.9) return '#58595c';
        return pick(
            ['#767779', '#838486', '#909194', '#9c9da0'],
            near[0].tone * 0.7 + n(x, y) * 0.3,
        );
    };
}
function snow(): Pixel {
    const n = noise(2, 1);
    return (x, y) => pick(['#e6eef6', '#eff5fa', '#f8fbfd'], n(x, y));
}
// ткань: едва заметное плетение
function cloth(hex: string): Pixel {
    const n = noise();
    const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return (x, y) => {
        const k = 0.94 + ((x + y) % 2) * 0.05 + n(x, y) * 0.08;
        return `#${channels
            .map((c) =>
                Math.min(255, Math.round(c * k))
                    .toString(16)
                    .padStart(2, '0'),
            )
            .join('')}`;
    };
}

const CLOTH = 11; // с этого номера в BLOCK_TYPES идёт ткань
const TILES = [
    // природные: их поворачиваем, чтобы узор не повторялся
    grassTop(),
    grassSide(),
    dirt(),
    stone(),
    logTop(),
    logSide(),
    sand(),
    leaves(),
    // рукотворные: рисунок должен стыковаться, поэтому не крутим
    planks(),
    cobble(),
    brickWall(8, 4, ['#93463a', '#a05042', '#ab5a4a'], '#b9aa9b'),
    brickWall(16, 8, ['#74767b', '#7e8085', '#888a8f'], '#54565b'),
    snow(),
    ...BLOCK_TYPES.slice(CLOTH).map((b) => cloth(b.color)),
];
const NATURAL = 8;

// [верх, бок, низ] для каждого типа из BLOCK_TYPES
export const BLOCK_TILES = [
    [0, 1, 2], // grass
    [2, 2, 2], // dirt
    [3, 3, 3], // stone
    [4, 5, 4], // wood
    [6, 6, 6], // sand
    [7, 7, 7], // leaves
    // дальше у каждого блока одна картинка на все стороны
    ...BLOCK_TYPES.slice(6).map((_, i) => [NATURAL + i, NATURAL + i, NATURAL + i]),
];

// все картинки лежат слоями в одной текстуре, поэтому мир по-прежнему рисуется за один раз
function createTexture() {
    const data = new Uint8Array(S * S * 4 * TILES.length);
    TILES.forEach((pixel, layer) => {
        for (let y = 0; y < S; y++)
            for (let x = 0; x < S; x++) {
                const color = pixel(x, y);
                const rgb = parseInt(color.slice(1, 7), 16);
                // в текстуре строки идут снизу вверх
                const i = (layer * S * S + (S - 1 - y) * S + x) * 4;
                data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, color.length > 7 ? 0 : 255], i);
            }
    });
    const texture = new DataArrayTexture(data, S, S, TILES.length);
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.magFilter = NearestFilter; // чёткие пиксели вблизи
    texture.minFilter = NearestMipmapLinearFilter; // без ряби вдали
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

const tileMap = { value: createTexture() };

const VERTEX_HEAD = `#include <common>
    attribute vec3 tiles; // верх, бок, низ
    varying vec3 vTile;
    varying float vShade;
    #ifdef USE_INSTANCING
        attribute uint aNear;
        float taken(ivec3 o) {
            int i = (o.x + 1) + (o.y + 1) * 3 + (o.z + 1) * 9;
            return float((aNear >> uint(i)) & 1u);
        }
    #endif`;

const VERTEX_BODY = `#include <begin_vertex>
    vec2 tileUv = uv;
    vShade = 1.0;
    #ifdef USE_INSTANCING
        // у каждого блока свой поворот текстуры и чуть своя яркость, чтобы узор не повторялся
        float rnd = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        if (tiles.y >= ${NATURAL}.0) {
            // доски и кирпичи не крутим
        } else if (abs(normal.y) > 0.5) {
            if (rnd > 0.5) tileUv = tileUv.yx;
            if (fract(rnd * 4.0) > 0.5) tileUv.x = 1.0 - tileUv.x;
        } else if (rnd > 0.5) tileUv.x = 1.0 - tileUv.x;
        vShade = 0.92 + 0.12 * fract(rnd * 7.0);

        // затенение углов: чем больше соседей у вершины, тем темнее
        ivec3 n = ivec3(normal);
        ivec3 c = ivec3(sign(position));
        ivec3 a = n.x != 0 ? ivec3(0, c.y, 0) : ivec3(c.x, 0, 0);
        ivec3 b = n.z != 0 ? ivec3(0, c.y, 0) : ivec3(0, 0, c.z);
        float s1 = taken(n + a), s2 = taken(n + b), s3 = taken(n + a + b);
        float dark = s1 + s2 > 1.5 ? 3.0 : s1 + s2 + s3;
        vShade *= 1.0 - dark * 0.17;
    #endif
    vTile = vec3(tileUv, normal.y > 0.5 ? tiles.x : normal.y < -0.5 ? tiles.z : tiles.y);`;

// обычный материал со светом и тенями, но цвет берём из нужного слоя
export function createBlockMaterial() {
    const material = new MeshLambertMaterial();
    material.onBeforeCompile = (shader) => {
        shader.uniforms.tileMap = tileMap;
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', VERTEX_HEAD)
            .replace('#include <begin_vertex>', VERTEX_BODY);
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
                uniform highp sampler2DArray tileMap;
                varying vec3 vTile;
                varying float vShade;`,
            )
            .replace(
                '#include <map_fragment>',
                `vec4 tile = texture(tileMap, vec3(vTile.xy, floor(vTile.z + 0.5)));
                ${isTouch ? '' : 'if (tile.a < 0.5) discard;'} // просветы в листве, телефонам это дорого
                diffuseColor.rgb *= tile.rgb;
                diffuseColor.rgb *= vShade;`,
            );
    };
    return material;
}

// отдельный кубик с текстурой блока: в руке у себя и у других игроков
const geometries = BLOCK_TILES.map((tiles) => {
    const geometry = new BoxGeometry();
    const count = geometry.attributes.position.count;
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) data.set(tiles, i * 3);
    geometry.setAttribute('tiles', new BufferAttribute(data, 3));
    return geometry;
});
export const blockGeometry = (type: number) => geometries[type] ?? geometries[0];

// ---------- картинки для хотбара и инвентаря ----------
function toCanvas(size: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    draw(ctx);
    return canvas;
}
const tileCanvases = TILES.map((pixel) =>
    toCanvas(S, (ctx) => {
        for (let y = 0; y < S; y++)
            for (let x = 0; x < S; x++) {
                ctx.fillStyle = pixel(x, y).slice(0, 7);
                ctx.fillRect(x, y, 1, 1);
            }
    }),
);

// кубик под углом: три грани, каждая со своей тенью
export const BLOCK_ICONS = BLOCK_TILES.map(([top, side]) =>
    toCanvas(96, (ctx) => {
        const face = (tile: number, shade: number, m: number[]) => {
            const [a, b, c, d, e, f] = m;
            ctx.setTransform(a / S, b / S, c / S, d / S, e, f);
            ctx.drawImage(tileCanvases[tile], 0, 0);
            ctx.fillStyle = `rgba(0,0,0,${shade})`;
            ctx.fillRect(0, 0, S, S);
        };
        face(top, 0, [44, 22, -44, 22, 48, 3]);
        face(side, 0.22, [44, 22, 0, 46, 4, 25]);
        face(side, 0.42, [44, -22, 0, 46, 48, 47]);
    }).toDataURL(),
);

export const STICK_ICON = toCanvas(S, (ctx) => {
    for (let i = 0; i < 12; i++) {
        const grip = i < 4;
        ctx.fillStyle = grip ? '#4c3322' : '#7d5730';
        ctx.fillRect(2 + i, 13 - i, grip ? 1 : 2, 2);
        ctx.fillStyle = grip ? '#6a4a33' : '#b58650';
        ctx.fillRect(2 + i, 12 - i, grip ? 1 : 2, 1);
    }
}).toDataURL();

// ---------- трещины ----------
const CRACK_STAGES = 8;
export const CRACKS = (() => {
    // трещины расползаются из середины, на каждой стадии видно всё больше точек
    const order: [number, number][] = [];
    const seen = new Set<string>();
    const tips = Array.from({ length: 7 }, (_, i) => ({ x: 8, y: 8, a: (i / 7) * Math.PI * 2 }));
    for (let step = 0; step < 14; step++)
        for (const t of tips) {
            t.a += (rand() - 0.5) * 1.5;
            t.x += Math.cos(t.a);
            t.y += Math.sin(t.a);
            const x = Math.round(t.x),
                y = Math.round(t.y);
            if (x < 0 || y < 0 || x >= S || y >= S || seen.has(`${x},${y}`)) continue;
            seen.add(`${x},${y}`);
            order.push([x, y]);
        }
    return Array.from({ length: CRACK_STAGES }, (_, stage) => {
        const map = new CanvasTexture(
            toCanvas(S, (ctx) => {
                ctx.fillStyle = 'black';
                const count = Math.ceil((order.length * (stage + 1)) / CRACK_STAGES);
                for (const [x, y] of order.slice(0, count)) ctx.fillRect(x, y, 1, 1);
            }),
        );
        map.magFilter = NearestFilter;
        return new MeshBasicMaterial({ map, transparent: true, opacity: 0.65, depthWrite: false });
    });
})();
