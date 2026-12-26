import { Vector3 } from 'three';

export const BLOCK_TYPES = [
    { name: 'grass', color: '#4caf50' },
    { name: 'dirt', color: '#8d6e63' },
    { name: 'stone', color: '#9e9e9e' },
    { name: 'wood', color: '#a1887f' },
    { name: 'sand', color: '#e6d690' },
];

// занятые клетки
export const solid = new Set<string>();
export const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

// размеры и позиция игрока
export const W = 0.3;
export const H = 1.8;
export const playerPos = new Vector3();

export function overlapsPlayer(x: number, y: number, z: number) {
    const p = playerPos;
    return (
        x + 0.5 > p.x - W &&
        x - 0.5 < p.x + W &&
        y + 0.5 > p.y &&
        y - 0.5 < p.y + H &&
        z + 0.5 > p.z - W &&
        z - 0.5 < p.z + W
    );
}
