import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
    Box3,
    BoxGeometry,
    Camera,
    EdgesGeometry,
    LineSegments,
    Ray,
    Raycaster,
    Vector2,
    Vector3,
} from 'three';
import { POSES, W, key, overlapsPlayer, pickBlock, playerBody, solid } from './world';
import { getEnergy, remotes, sendEdit, sendPush, sendSwing, showTired } from './net';
import { isPlaying, isTouch, touch, touchActions } from './input';
import { swingHand } from './swing';

const REACH = 6; // как далеко дотягивается рука
const PUSH_REACH = 3.5;
const OUTLINE = new EdgesGeometry(new BoxGeometry(1.004, 1.004, 1.004));

// ближайший игрок, в которого смотрим
function pickPlayer(from: Vector3, dir: Vector3) {
    const ray = new Ray(from, dir);
    const box = new Box3(),
        point = new Vector3();
    let best: { id: string; dist: number } | null = null;
    for (const [id, p] of remotes) {
        box.min.set(p.x - W, p.y, p.z - W);
        box.max.set(p.x + W, p.y + POSES[p.pose].h, p.z + W);
        if (!ray.intersectBox(box, point)) continue;
        const dist = point.distanceTo(from);
        if (dist <= PUSH_REACH && (!best || dist < best.dist)) best = { id, dist };
    }
    return best;
}

const raycaster = new Raycaster();

// с мышкой целимся в центр экрана, на телефоне туда, куда нажал палец
function aimDir(camera: Camera, at?: { x: number; y: number }) {
    if (!at) return camera.getWorldDirection(new Vector3());
    const x = (at.x / window.innerWidth) * 2 - 1;
    const y = 1 - (at.y / window.innerHeight) * 2;
    raycaster.setFromCamera(new Vector2(x, y), camera);
    return raycaster.ray.direction.clone();
}

type Hands = { push?: boolean; break?: boolean; place?: number };

// сами мир не меняем: просим сервер и ждём, пока он разошлёт изменение
function act(camera: Camera, dir: Vector3, can: Hands) {
    const hit = pickBlock(camera.position, dir, REACH);
    swingHand();
    sendSwing();

    // игрок ближе блока: толкаем его
    const target = can.push ? pickPlayer(camera.position, dir) : null;
    if (target && (!hit || target.dist < hit.dist)) return sendPush(target.id);
    if (!hit) return;
    if (getEnergy() < 1) return showTired();

    if (can.break) sendEdit(hit.x, hit.y, hit.z, null);
    if (can.place !== undefined) {
        const x = hit.x + hit.nx,
            y = hit.y + hit.ny,
            z = hit.z + hit.nz;
        if (!solid.has(key(x, y, z)) && !overlapsPlayer(x, y, z)) sendEdit(x, y, z, can.place);
    }
}

// рамка на блоке под прицелом, ломание и постановка
export function Builder({ selected }: { selected: number }) {
    const outline = useRef<LineSegments>(null);
    const camera = useThree((s) => s.camera);

    // чтобы и другие видели, что у нас в руке
    useEffect(() => {
        playerBody.item = selected;
    }, [selected]);

    useFrame(() => {
        for (const a of touchActions.splice(0)) {
            const dir = aimDir(camera, a);
            act(
                camera,
                dir,
                a.kind === 'break' ? { break: true } : { push: true, place: selected },
            );
        }

        const o = outline.current!;
        const hit =
            isTouch && !touch.aim
                ? null
                : pickBlock(camera.position, aimDir(camera, touch.aim ?? undefined), REACH);
        o.visible = hit !== null;
        if (hit) o.position.set(hit.x, hit.y, hit.z);
    });

    useEffect(() => {
        if (isTouch) return;
        const onDown = (e: PointerEvent) => {
            if (!isPlaying()) return;
            if (e.button === 0) act(camera, aimDir(camera), { push: true, break: true });
            if (e.button === 2) act(camera, aimDir(camera), { place: selected });
        };
        window.addEventListener('pointerdown', onDown);
        return () => window.removeEventListener('pointerdown', onDown);
    }, [camera, selected]);

    return (
        <lineSegments ref={outline} geometry={OUTLINE}>
            <lineBasicMaterial color="#000" transparent opacity={0.6} />
        </lineSegments>
    );
}
