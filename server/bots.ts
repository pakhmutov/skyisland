import { randomUUID } from 'node:crypto';
import { Vector3 } from 'three';
import { HILL_TOP, POSES, STAND, collides, groundAt } from '../src/world';
import { STICK } from '../src/rules';

// Боты живут на сервере и ходят по тем же правилам, что и люди. Клиент не знает, что это боты.

const NAMES = ['Rusty [bot]', 'Pixel [bot]', 'Dusty [bot]'];
const SPEED = 4.2; // человек бегает 5, поэтому от бота можно уйти
const JUMP = 8,
    GRAVITY = 25;
const PUSH_SPEED = 11,
    PUSH_UP = 6;
const PUSH_REACH = 2.4;
const H = POSES[STAND].h;

export type Target = { id: string; x: number; y: number; z: number };

export class Bot {
    readonly id = randomUUID();
    readonly name: string;
    pos = new Vector3();
    ry = 0;
    rx = 0;
    private vel = new Vector3(); // падение и полёт от толчков
    private walk = new Vector3();
    private onGround = false;
    private goal = { x: 0, z: 0, until: 0 };
    private nextPush = 0;
    private stuck = { x: 0, z: 0, since: 0 };

    constructor(taken: string[]) {
        this.name = NAMES.find((n) => !taken.includes(n)) ?? NAMES[0];
        this.spawn();
    }

    get state() {
        const { x, y, z } = this.pos;
        return { x, y, z, ry: this.ry, rx: this.rx, pose: STAND, item: STICK };
    }

    spawn() {
        const a = Math.random() * Math.PI * 2;
        const x = Math.round(Math.cos(a) * 20),
            z = Math.round(Math.sin(a) * 20);
        this.pos.set(x, groundAt(x, z) + 3, z);
        this.vel.set(0, 0, 0);
        this.walk.set(0, 0, 0);
        this.stuck = { x, z, since: Date.now() };
    }

    push(x: number, z: number, power: number) {
        const speed = PUSH_SPEED * power;
        this.vel.set(x * speed, PUSH_UP * (0.7 + power * 0.3), z * speed);
        // после удара не сразу приходит в себя
        this.nextPush = Math.max(this.nextPush, Date.now() + 700);
    }

    // возвращает id того, кого ударил
    step(dt: number, others: Target[]): string | null {
        const now = Date.now();
        const p = this.pos;

        const near = others
            .filter((o) => o.id !== this.id)
            .map((o) => ({ ...o, dist: Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z) }))
            .sort((a, b) => a.dist - b.dist)[0];
        const onHill = Math.abs(p.x) < 3 && Math.abs(p.z) < 3 && p.y > HILL_TOP;

        // куда идём: на гору, а на ней бродим или наступаем на соперника
        if (now > this.goal.until) {
            const spread = onHill ? 1.6 : 1;
            this.goal = {
                x: (Math.random() - 0.5) * 2 * spread,
                z: (Math.random() - 0.5) * 2 * spread,
                until: now + 1000 + Math.random() * 1500,
            };
        }
        const chase =
            onHill && near && near.dist < 4 && Math.abs(near.x) < 3 && Math.abs(near.z) < 3;
        const wish = new Vector3(
            (chase ? near.x : this.goal.x) - p.x,
            0,
            (chase ? near.z : this.goal.z) - p.z,
        );
        const far = wish.length();
        const moving = far > (chase ? 1.3 : 0.3);
        wish.normalize().multiplyScalar(moving ? SPEED : 0);

        // смотрим на соперника или по ходу движения
        const look = near && near.dist < 5 ? { x: near.x - p.x, z: near.z - p.z } : wish;
        if (Math.hypot(look.x, look.z) > 0.1) this.ry = Math.atan2(look.x, look.z);

        this.walk.lerp(wish, 1 - Math.exp(-(this.onGround ? 9 : 2.2) * dt));
        this.vel.y -= GRAVITY * dt;

        let blocked = false;
        for (const axis of ['x', 'z'] as const) {
            const before = p[axis];
            p[axis] += (this.walk[axis] + this.vel[axis]) * dt;
            if (collides(p, H)) {
                p[axis] = before;
                blocked = true;
            }
        }
        const friction = Math.exp(-(this.onGround ? 8 : 2) * dt);
        this.vel.x *= friction;
        this.vel.z *= friction;
        if (blocked && moving && this.onGround) this.vel.y = JUMP;

        const y = p.y;
        p.y += this.vel.y * dt;
        this.onGround = false;
        if (collides(p, H)) {
            p.y = y;
            this.onGround = this.vel.y < 0;
            this.vel.y = 0;
        }

        // остров откатился, и бот оказался в земле: поднимаем на поверхность
        for (let i = 0; i < 64 && collides(p, H); i++) p.y = Math.round(p.y) + 0.5;

        // упал с острова или засел в яме: появляется заново
        if (onHill || Math.hypot(p.x - this.stuck.x, p.z - this.stuck.z) > 1.5)
            this.stuck = { x: p.x, z: p.z, since: now };
        if (p.y < -30 || now - this.stuck.since > 6000) this.spawn();

        // бьём не мгновенно и не по расписанию, чтобы было похоже на человека
        if (near && near.dist < PUSH_REACH && now > this.nextPush) {
            this.nextPush = now + 2000 + Math.random() * 2000;
            return near.id;
        }
        return null;
    }
}
