import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { InstancedBufferAttribute, InstancedMesh, Object3D } from 'three';
import { getBlocks, subscribeWorld } from './world';
import { BLOCK_TILES, createBlockMaterial } from './textures';

const MAX = 50000; // сколько блоков можем нарисовать

const material = createBlockMaterial();
const TILE_DATA = new Float32Array(MAX * 3);
const NEAR_DATA = new Uint32Array(MAX);

// только рисует мир, вся логика в Builder и world
export function Chunk() {
    const ref = useRef<InstancedMesh>(null);
    const tiles = useRef<InstancedBufferAttribute>(null);
    const near = useRef<InstancedBufferAttribute>(null);
    const blocks = useSyncExternalStore(subscribeWorld, getBlocks);

    useLayoutEffect(() => {
        const mesh = ref.current!;
        const dummy = new Object3D();
        mesh.count = Math.min(blocks.length, MAX);
        for (let i = 0; i < mesh.count; i++) {
            const b = blocks[i];
            dummy.position.set(b.x, b.y, b.z);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
            const [top, side, bottom] = BLOCK_TILES[b.type];
            tiles.current!.setXYZ(i, top, side, bottom);
            near.current!.setX(i, b.near);
        }
        mesh.instanceMatrix.needsUpdate = true;
        tiles.current!.needsUpdate = true;
        near.current!.needsUpdate = true;
        mesh.computeBoundingSphere();
    }, [blocks]);

    return (
        <instancedMesh ref={ref} args={[undefined, material, MAX]} castShadow receiveShadow>
            <boxGeometry>
                <instancedBufferAttribute
                    ref={tiles}
                    attach="attributes-tiles"
                    args={[TILE_DATA, 3]}
                />
                <instancedBufferAttribute
                    ref={near}
                    attach="attributes-aNear"
                    args={[NEAR_DATA, 1]}
                />
            </boxGeometry>
        </instancedMesh>
    );
}
