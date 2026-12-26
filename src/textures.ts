import {
    DataArrayTexture,
    MeshLambertMaterial,
    NearestFilter,
    NearestMipmapLinearFilter,
    RepeatWrapping,
    SRGBColorSpace,
} from 'three';

const S = 16; // пикселей в стороне блока
type Pixel = (x: number, y: number) => string; // y = 0 это верх картинки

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
const LEAVES = ['#1f5220', '#2b6b2a', '#357d33', '#41903d', '#2b6b2a'];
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
function leaves(): Pixel {
    const n = noise(2, 2),
        fine = noise();
    return (x, y) =>
        fine(x, y) > 0.9 ? '#163d18' : pick(LEAVES, n(x, y) * 0.5 + fine(x, y) * 0.5);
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

const TILES = [grassTop(), grassSide(), dirt(), stone(), logTop(), logSide(), sand(), leaves()];

// [верх, бок, низ] для каждого типа из BLOCK_TYPES
export const BLOCK_TILES = [
    [0, 1, 2], // grass
    [2, 2, 2], // dirt
    [3, 3, 3], // stone
    [4, 5, 4], // wood
    [6, 6, 6], // sand
    [7, 7, 7], // leaves
];

// все картинки лежат слоями в одной текстуре, поэтому мир по-прежнему рисуется за один раз
function createTexture() {
    const data = new Uint8Array(S * S * 4 * TILES.length);
    TILES.forEach((pixel, layer) => {
        for (let y = 0; y < S; y++)
            for (let x = 0; x < S; x++) {
                const rgb = parseInt(pixel(x, y).slice(1), 16);
                // в текстуре строки идут снизу вверх
                const i = (layer * S * S + (S - 1 - y) * S + x) * 4;
                data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], i);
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

// обычный материал со светом и тенями, но цвет берём из нужного слоя
export function createBlockMaterial() {
    const material = new MeshLambertMaterial();
    const tileMap = { value: createTexture() };
    material.onBeforeCompile = (shader) => {
        shader.uniforms.tileMap = tileMap;
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                `#include <common>
        attribute vec3 tiles; // верх, бок, низ
        varying vec3 vTile;`,
            )
            .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
        vTile = vec3(uv, normal.y > 0.5 ? tiles.x : normal.y < -0.5 ? tiles.z : tiles.y);`,
            );
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
        uniform highp sampler2DArray tileMap;
        varying vec3 vTile;`,
            )
            .replace(
                '#include <map_fragment>',
                `
        diffuseColor *= texture(tileMap, vec3(vTile.xy, floor(vTile.z + 0.5)));`,
            );
    };
    return material;
}

// картинка блока для хотбара
export const BLOCK_ICONS = BLOCK_TILES.map(([, side]) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = S;
    const ctx = canvas.getContext('2d')!;
    for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
            ctx.fillStyle = TILES[side](x, y);
            ctx.fillRect(x, y, 1, 1);
        }
    return canvas.toDataURL();
});
