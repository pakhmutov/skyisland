import { Vector3 } from 'three';
import { getSettings, subscribeSettings } from './settings';
import { key, solid } from './world';

// Все звуки собираются на лету из шума и простых волн, звуковых файлов в игре нет.

const HEAR = 28; // дальше стольких блоков ничего не слышно

let ctx: AudioContext | null = null;
let master: GainNode;
let noise: AudioBuffer;

// браузер разрешает звук только после клика, поэтому зовём это из кнопки Play
export function startAudio() {
    if (!ctx) {
        ctx = new AudioContext();
        // сглаживает пики, когда много звуков сразу
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -14;
        limiter.ratio.value = 8;
        master = ctx.createGain();
        master.gain.value = getSettings().volume;
        master.connect(limiter).connect(ctx.destination);
        subscribeSettings(() => {
            master.gain.value = getSettings().volume;
        });

        noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        startWind(ctx);

        // свернули вкладку: тишина
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) void ctx?.suspend();
            else void ctx?.resume();
        });
    }
    void ctx.resume();
}

// ---------- где звучит ----------
const ear = new Vector3(),
    earRight = new Vector3(1, 0, 0);
export function moveEar(pos: Vector3, right: Vector3) {
    ear.copy(pos);
    earRight.copy(right);
}

export type Place = { x: number; y: number; z: number };

// куда подключать звук: тише с расстоянием и левее или правее. null, если не слышно
function output(at?: Place): AudioNode | null {
    if (!ctx || ctx.state !== 'running') return null;
    if (!at) return master;
    const to = new Vector3(at.x, at.y, at.z).sub(ear);
    const dist = to.length();
    if (dist > HEAR) return null;
    const gain = ctx.createGain();
    gain.gain.value = (1 - dist / HEAR) ** 2;
    // Safari до 14.1 такого не умеет, там просто без сторон
    if (ctx.createStereoPanner && dist > 0.5) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = Math.max(-1, Math.min(1, to.normalize().dot(earRight))) * 0.8;
        gain.connect(pan).connect(master);
    } else gain.connect(master);
    return gain;
}

// ---------- кирпичики ----------
const vary = (v: number, by = 0.12) => v * (1 + (Math.random() * 2 - 1) * by);

// короткий шум через фильтр: шорохи, шаги, удары
type Hiss = {
    type?: BiquadFilterType;
    from: number; // частота фильтра в начале и в конце
    to?: number;
    q?: number;
    time: number;
    gain: number;
    attack?: number;
    delay?: number;
};
function hiss(out: AudioNode, h: Hiss) {
    const c = ctx!;
    const t = c.currentTime + (h.delay ?? 0);
    const source = c.createBufferSource();
    source.buffer = noise;
    const filter = c.createBiquadFilter();
    filter.type = h.type ?? 'bandpass';
    filter.Q.value = h.q ?? 1;
    const from = vary(h.from);
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(((h.to ?? h.from) / h.from) * from, t + h.time);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(h.gain, t + (h.attack ?? 0.004));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + h.time);
    source.connect(filter).connect(gain).connect(out);
    source.start(t, Math.random(), h.time + 0.05);
}

// тон со съезжающей высотой: стук, глухой удар, сигналы
type Tone = {
    type?: OscillatorType;
    from: number;
    to?: number;
    time: number;
    gain: number;
    delay?: number;
    exact?: boolean; // ноты не расстраиваем
};
function tone(out: AudioNode, o: Tone) {
    const c = ctx!;
    const t = c.currentTime + (o.delay ?? 0);
    const osc = c.createOscillator();
    osc.type = o.type ?? 'sine';
    const from = o.exact ? o.from : vary(o.from, 0.08);
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(((o.to ?? o.from) / o.from) * from, t + o.time);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(o.gain, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + o.time);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + o.time + 0.02);
}

// ---------- материалы ----------
type Material = 'grass' | 'dirt' | 'sand' | 'stone' | 'wood' | 'leaves' | 'snow' | 'cloth';
// в том же порядке, что BLOCK_TYPES
const MATERIALS: Material[] = [
    'grass',
    'dirt',
    'stone',
    'wood',
    'sand',
    'leaves',
    'wood',
    'stone',
    'stone',
    'stone',
    'snow',
];
const materialOf = (type: number) => MATERIALS[type] ?? 'cloth';

// один «тук» по материалу. power: шаг тихий, ломание громче, сломанный блок громче всего
function knock(out: AudioNode, material: Material, power: number, long = 1) {
    const g = power;
    switch (material) {
        case 'grass':
            hiss(out, { from: 1500, to: 700, q: 0.7, time: 0.1 * long, gain: 0.5 * g });
            return hiss(out, { type: 'lowpass', from: 320, time: 0.07 * long, gain: 0.6 * g });
        case 'leaves':
            hiss(out, { from: 3600, to: 2200, q: 0.6, time: 0.12 * long, gain: 0.45 * g });
            return hiss(out, { from: 2600, q: 0.8, time: 0.08 * long, gain: 0.3 * g, delay: 0.03 });
        case 'dirt':
            hiss(out, { from: 700, to: 350, q: 0.8, time: 0.1 * long, gain: 1.3 * g });
            return hiss(out, { type: 'lowpass', from: 240, time: 0.08 * long, gain: 0.8 * g });
        case 'sand':
            return hiss(out, {
                from: 3000,
                to: 1800,
                q: 0.5,
                time: 0.13 * long,
                gain: 0.5 * g,
                attack: 0.015,
            });
        case 'snow':
            hiss(out, {
                from: 1100,
                to: 1700,
                q: 2.5,
                time: 0.12 * long,
                gain: 1.4 * g,
                attack: 0.02,
            });
            return hiss(out, { type: 'lowpass', from: 420, time: 0.08 * long, gain: 0.5 * g });
        case 'stone':
            hiss(out, { from: 2400, to: 1500, q: 1.4, time: 0.05 * long, gain: 0.7 * g });
            return tone(out, {
                type: 'triangle',
                from: 340,
                to: 190,
                time: 0.06 * long,
                gain: 0.35 * g,
            });
        case 'wood':
            hiss(out, { from: 850, q: 2, time: 0.05 * long, gain: 0.6 * g });
            return tone(out, {
                type: 'triangle',
                from: 230,
                to: 130,
                time: 0.09 * long,
                gain: 0.55 * g,
            });
        case 'cloth':
            return hiss(out, {
                type: 'lowpass',
                from: 620,
                to: 260,
                time: 0.1 * long,
                gain: 0.8 * g,
            });
    }
}

// ---------- звуки игры ----------
export function playStep(feet: Place, own = false) {
    const type = solid.get(key(Math.round(feet.x), Math.round(feet.y - 0.6), Math.round(feet.z)));
    if (type === undefined) return;
    const out = output(own ? undefined : feet);
    if (out) knock(out, materialOf(type), own ? 0.3 : 0.45);
}

export function playLand(feet: Place, speed: number) {
    const out = output();
    if (!out) return;
    const power = Math.min(speed / 20, 1);
    tone(out, { from: 120, to: 55, time: 0.13, gain: 0.5 * power });
    const type = solid.get(key(Math.round(feet.x), Math.round(feet.y - 0.6), Math.round(feet.z)));
    if (type !== undefined) knock(out, materialOf(type), 0.5 * power, 1.3);
}

export function playDig(at: Place, type: number) {
    const out = output(at);
    if (out) knock(out, materialOf(type), 0.6);
}

export function playBreak(at: Place, type: number) {
    const out = output(at);
    if (!out) return;
    // несколько стуков вразнобой: блок рассыпается
    knock(out, materialOf(type), 0.9, 1.8);
    for (const delay of [45, 95])
        setTimeout(() => ctx && knock(out, materialOf(type), 0.45, 1.3), delay);
}

export function playPlace(at: Place, type: number) {
    const out = output(at);
    if (!out) return;
    knock(out, materialOf(type), 0.75, 1.2);
    tone(out, { from: 170, to: 110, time: 0.07, gain: 0.25 });
}

export function playSwing(at?: Place) {
    const out = output(at);
    if (out) hiss(out, { from: 500, to: 1500, q: 1.2, time: 0.16, gain: 0.4, attack: 0.05 });
}

// удар по игроку: рукой глухо, палкой со звонким деревянным щелчком
export function playHit(at: Place | undefined, power: number) {
    const out = output(at);
    if (!out) return;
    tone(out, { from: 160, to: 50, time: 0.16, gain: 0.8 });
    hiss(out, { type: 'lowpass', from: 900, to: 250, time: 0.1, gain: 0.7 });
    if (power <= 1) return;
    tone(out, { type: 'triangle', from: 620, to: 380, time: 0.07, gain: 0.6 });
    hiss(out, { from: 1900, q: 2, time: 0.05, gain: 0.8 });
}

const notes = (list: number[], step: number, time: number, gain: number) => {
    const out = output();
    if (!out) return;
    list.forEach((from, i) =>
        tone(out, { type: 'triangle', from, time, gain, delay: i * step, exact: true }),
    );
};
export const playCrowned = () => notes([392, 523, 659], 0.09, 0.35, 0.22); // гора наша
export const playLost = () => notes([392, 294], 0.11, 0.3, 0.18); // нас сбили
export const playTick = () => notes([880], 0, 0.09, 0.14); // последние секунды раунда
export const playRoundEnd = () => notes([523, 659, 784, 1047, 784, 1047], 0.13, 0.5, 0.2);

// тихий ветер: остров всё-таки в небе
function startWind(c: AudioContext) {
    const source = c.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    const gain = c.createGain();
    gain.gain.value = 0.035;
    // медленная волна меняет громкость, будто порывы
    const gust = c.createOscillator();
    gust.frequency.value = 0.09;
    const depth = c.createGain();
    depth.gain.value = 0.018;
    gust.connect(depth).connect(gain.gain);
    source.connect(filter).connect(gain).connect(master);
    source.start();
    gust.start();
}
