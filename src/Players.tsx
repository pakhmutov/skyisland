import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CanvasTexture, Group, MathUtils, SRGBColorSpace, Vector3 } from 'three';
import {
    connect,
    getHill,
    getRoster,
    onTick,
    remotes,
    sendMove,
    subscribe,
    subscribeHill,
    swings,
} from './net';
import { swingAngle } from './swing';
import { HeldItem } from './HeldItem';
import { EMPTY, STICK } from './rules';
import { playStep } from './sound';
import { CRAWL, CROUCH, POSES, playerBody, playerPos, STAND } from './world';

const SEND_EVERY = 0.05; // шлём свою позицию 20 раз в секунду
const SHIRTS = ['#e53935', '#1e88e5', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1'];
const SKIN = '#e0a878',
    PANTS = '#3b4a8c',
    HAIR = '#4a2f1b';

type Vec3 = [number, number, number];

function Box({ at, size, color }: { at: Vec3; size: Vec3; color: string }) {
    return (
        <mesh castShadow position={at}>
            <boxGeometry args={size} />
            <meshLambertMaterial color={color} />
        </mesh>
    );
}

function NameTag({ name }: { name: string }) {
    const { texture, width } = useMemo(() => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d')!;
        const font = 'bold 40px monospace';
        ctx.font = font;
        canvas.width = Math.ceil(ctx.measureText(name).width) + 24;
        canvas.height = 56;
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = font; // смена размера холста сбрасывает шрифт
        ctx.fillStyle = 'white';
        ctx.textBaseline = 'middle';
        ctx.fillText(name, 12, 30);
        const texture = new CanvasTexture(canvas);
        texture.colorSpace = SRGBColorSpace;
        return { texture, width: canvas.width / canvas.height };
    }, [name]);
    useEffect(() => () => texture.dispose(), [texture]);

    return (
        <sprite scale={[width * 0.3, 0.3, 1]}>
            <spriteMaterial map={texture} transparent depthWrite={false} />
        </sprite>
    );
}

// корона у того, кто набрал больше всех
function Crown() {
    return (
        <group position={[0, 0.5, 0]}>
            <Box at={[0, 0.04, 0]} size={[0.5, 0.1, 0.5]} color="#f2b632" />
            {[-0.2, 0, 0.2].flatMap((a) =>
                [
                    [a, -0.22],
                    [a, 0.22],
                    [-0.22, a],
                    [0.22, a],
                ].map(([x, z]) => (
                    <Box
                        key={`${x},${z}`}
                        at={[x, 0.15, z]}
                        size={[0.08, 0.14, 0.08]}
                        color="#ffd766"
                    />
                )),
            )}
        </group>
    );
}

const getLeader = () => getHill().scores[0]?.id;

function Avatar({ id, name }: { id: string; name: string }) {
    const leader = useSyncExternalStore(subscribeHill, getLeader) === id;
    const group = useRef<Group>(null);
    const lean = useRef<Group>(null); // всё тело: ложится, когда ползём
    const upper = useRef<Group>(null); // верх: наклоняется, когда присели
    const tag = useRef<Group>(null);
    const head = useRef<Group>(null);
    const armL = useRef<Group>(null);
    const armR = useRef<Group>(null);
    const legL = useRef<Group>(null);
    const legR = useRef<Group>(null);
    const [item, setItem] = useState(EMPTY); // что держит
    const walk = useRef({ ready: false, phase: 0, swing: 0, crouch: 0, crawl: 0 });
    const shirt = SHIRTS[parseInt(id.slice(0, 4), 16) % SHIRTS.length];

    useFrame((_, delta) => {
        const g = group.current;
        const target = remotes.get(id);
        if (!g || !target) return;
        const w = walk.current;

        // позиция приходит 20 раз в секунду, а кадров 60: плавно догоняем
        const k = w.ready ? 1 - Math.exp(-15 * delta) : 1;
        const dx = (target.x - g.position.x) * k;
        const dz = (target.z - g.position.z) * k;
        g.position.x += dx;
        g.position.y += (target.y - g.position.y) * k;
        g.position.z += dz;

        // поворачиваемся по короткой стороне
        const turn = target.ry - g.rotation.y;
        g.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;

        // плавно переходим между позами, 0 стоим, 1 полностью в позе
        w.crouch = MathUtils.damp(w.crouch, target.pose === CROUCH ? 1 : 0, 14, delta);
        w.crawl = MathUtils.damp(w.crawl, target.pose === CRAWL ? 1 : 0, 10, delta);
        const tilt = w.crouch * 0.45;
        const lying = w.crawl * (Math.PI / 2);
        lean.current!.rotation.x = lying;
        lean.current!.position.set(0, w.crawl * 0.2, w.crawl * -0.9);
        upper.current!.rotation.x = tilt;
        upper.current!.position.set(0, 0.7 - w.crouch * 0.12, w.crouch * -0.12);
        head.current!.rotation.x = -target.rx - tilt - lying * 0.85;
        tag.current!.position.y = MathUtils.damp(
            tag.current!.position.y,
            POSES[target.pose].h + 0.35,
            12,
            delta,
        );

        // чем быстрее идёт, тем шире шаг
        const speed = w.ready ? Math.min(Math.hypot(dx, dz) / Math.max(delta, 0.001), 6) : 0;
        w.ready = true;
        const strides = Math.floor(w.phase / Math.PI);
        w.phase += speed * delta * 2.2;
        // в воздухе под ногами пусто, и playStep сам промолчит
        if (Math.floor(w.phase / Math.PI) > strides && target.pose === STAND) playStep(target);
        w.swing = MathUtils.damp(w.swing, Math.min(speed / 5, 1) * 0.8, 10, delta);
        const angle = Math.sin(w.phase) * w.swing;
        const reach = w.crawl * -2.7; // ползком руки вытянуты вперёд
        legL.current!.rotation.x = -angle;
        legR.current!.rotation.x = angle;
        if (target.item !== item) setItem(target.item);
        armL.current!.rotation.x = reach + angle;
        // правая рука чуть вперёд, если в ней что-то есть
        armR.current!.rotation.x =
            reach - (item === EMPTY ? 0 : 0.3) - angle * 0.7 - swingAngle(swings.get(id));
    });

    return (
        <group ref={group}>
            <group ref={lean}>
                <group ref={upper} position={[0, 0.7, 0]}>
                    <group ref={head} position={[0, 0.65, 0]}>
                        <Box at={[0, 0.22, 0]} size={[0.45, 0.45, 0.45]} color={SKIN} />
                        <Box at={[0, 0.4, 0]} size={[0.47, 0.14, 0.47]} color={HAIR} />
                        <Box at={[-0.1, 0.22, 0.225]} size={[0.08, 0.07, 0.02]} color="#1b1b3a" />
                        <Box at={[0.1, 0.22, 0.225]} size={[0.08, 0.07, 0.02]} color="#1b1b3a" />
                        <Box at={[0, 0.09, 0.225]} size={[0.14, 0.04, 0.02]} color="#9c6644" />
                        {leader && <Crown />}
                    </group>
                    <Box at={[0, 0.32, 0]} size={[0.45, 0.66, 0.25]} color={shirt} />

                    {/* конечности крутятся вокруг плеча и бедра, поэтому кубики опущены вниз от центра группы */}
                    {[
                        { ref: armL, x: 0.325 },
                        { ref: armR, x: -0.325 },
                    ].map(({ ref, x }) => (
                        <group key={x} ref={ref} position={[x, 0.62, 0]}>
                            <Box at={[0, -0.12, 0]} size={[0.2, 0.3, 0.24]} color={shirt} />
                            <Box at={[0, -0.45, 0]} size={[0.19, 0.36, 0.23]} color={SKIN} />
                            {ref === armR && (
                                <group
                                    position={[0, -0.62, item === STICK ? 0.05 : 0.14]}
                                    rotation={item === STICK ? [1.2, 0, 0] : [0, 0.5, 0]}
                                    scale={item === STICK ? 1 : 0.26}
                                >
                                    <HeldItem item={item} />
                                </group>
                            )}
                        </group>
                    ))}
                </group>
                {[
                    { ref: legL, x: 0.115 },
                    { ref: legR, x: -0.115 },
                ].map(({ ref, x }) => (
                    <group key={x} ref={ref} position={[x, 0.7, 0]}>
                        <Box at={[0, -0.35, 0]} size={[0.215, 0.7, 0.24]} color={PANTS} />
                    </group>
                ))}
            </group>
            <group ref={tag} position={[0, 2.15, 0]}>
                <NameTag name={name} />
            </group>
        </group>
    );
}

export function Players() {
    const roster = useSyncExternalStore(subscribe, getRoster);
    const elapsed = useRef(0);

    useEffect(() => connect(), []);

    const camera = useThree((s) => s.camera);

    const send = () => {
        const look = camera.getWorldDirection(new Vector3());
        sendMove({
            x: playerPos.x,
            y: playerPos.y,
            z: playerPos.z,
            ry: Math.atan2(look.x, look.z),
            rx: Math.asin(MathUtils.clamp(look.y, -1, 1)),
            pose: playerBody.pose,
            item: playerBody.item,
        });
    };

    useFrame((_, delta) => {
        elapsed.current += delta;
        if (elapsed.current < SEND_EVERY) return;
        elapsed.current = 0;
        send();
    });

    // в скрытом окне кадров нет, шлём позицию по тику сервера
    useEffect(() =>
        onTick(() => {
            if (document.hidden) send();
        }),
    );

    return roster.map((p) => <Avatar key={p.id} id={p.id} name={p.name} />);
}
