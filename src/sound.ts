import { Vector3 } from 'three';
import { getSettings, subscribeSettings } from './settings';
import { SPRITE, type SampleName } from './soundSprite';
import { key, solid } from './world';

// Шаги, удары и блоки это живые записи Kenney (CC0), они лежат одним файлом sounds.mp3.
// Каждый раз чуть меняем высоту и громкость, поэтому одна запись не надоедает.
// Синтезатором сделаны только мелодии и ветер.

const HEAR = 28; // дальше стольких блоков ничего не слышно

let ctx: AudioContext | null = null;
let master: GainNode;
let noise: AudioBuffer;
let samples: AudioBuffer | null = null;
let shift = 0; // mp3 добавляет в начало немного тишины, у каждого браузера свою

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
        void loadSamples(ctx);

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

async function loadSamples(c: AudioContext) {
    try {
        const file = await (await fetch('/sounds.mp3')).arrayBuffer();
        const buffer = await c.decodeAudioData(file);
        const data = buffer.getChannelData(0);
        const first = data.findIndex((v) => Math.abs(v) > 0.02);
        shift = first / buffer.sampleRate - SPRITE.grass[0][0];
        samples = buffer;
    } catch {
        // не загрузилось: играем без этих звуков
    }
}

// слой звука: запись, скорость (меньше 1 ниже и дольше) и громкость
type Layer = [name: SampleName, rate: number, gain: number];
function sample(out: AudioNode, [name, rate, level]: Layer, power = 1, delay = 0) {
    if (!samples || !ctx) return;
    const takes = SPRITE[name];
    const [start, length] = takes[Math.floor(Math.random() * takes.length)];
    const source = ctx.createBufferSource();
    source.buffer = samples;
    source.playbackRate.value = vary(rate, 0.07);
    const gain = ctx.createGain();
    gain.gain.value = vary(level * power, 0.15);
    source.connect(gain).connect(out);
    source.start(ctx.currentTime + delay, Math.max(0, start + shift - 0.003), length);
}
const play = (out: AudioNode, layers: Layer[], power = 1, delay = 0) =>
    layers.forEach((l) => sample(out, l, power, delay));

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

type Voice = { step: Layer[]; dig: Layer[]; break: Layer[]; place: Layer[] };
const VOICES: Record<Material, Voice> = {
    grass: {
        step: [['grass', 1, 0.8]],
        dig: [
            ['grass', 0.85, 0.7],
            ['soft', 1, 0.25],
        ],
        break: [
            ['grass', 0.7, 1.1],
            ['thud', 1.1, 0.4],
        ],
        place: [
            ['grass', 0.9, 0.6],
            ['soft', 0.9, 0.7],
        ],
    },
    dirt: {
        step: [
            ['grass', 0.8, 0.7],
            ['soft', 0.9, 0.2],
        ],
        dig: [
            ['grass', 0.72, 0.7],
            ['soft', 0.85, 0.4],
        ],
        break: [
            ['grass', 0.6, 1.1],
            ['thud', 1, 0.5],
        ],
        place: [
            ['grass', 0.75, 0.5],
            ['soft', 0.8, 0.8],
        ],
    },
    sand: {
        step: [
            ['carpet', 0.85, 0.5],
            ['grass', 0.9, 0.35],
        ],
        dig: [['grass', 0.65, 0.6]],
        break: [
            ['grass', 0.55, 1],
            ['snow', 0.8, 0.4],
        ],
        place: [
            ['carpet', 0.7, 0.8],
            ['grass', 0.7, 0.4],
        ],
    },
    stone: {
        step: [['stone', 1, 0.7]],
        dig: [['mining', 1.1, 0.55]],
        break: [
            ['mining', 0.8, 0.9],
            ['chip', 0.7, 0.5],
        ],
        place: [
            ['chip', 0.75, 0.8],
            ['stone', 0.7, 0.5],
        ],
    },
    wood: {
        step: [['wood', 1, 0.8]],
        dig: [['knock', 0.95, 0.7]],
        break: [
            ['plank', 0.85, 1],
            ['knock', 0.7, 0.5],
        ],
        place: [['plank', 1.1, 0.9]],
    },
    leaves: {
        step: [['grass', 1.2, 0.7]],
        dig: [['grass', 1.3, 0.7]],
        break: [
            ['grass', 1.05, 0.9],
            ['grass', 1.4, 0.5],
        ],
        place: [['grass', 1.15, 0.9]],
    },
    snow: {
        step: [['snow', 1, 0.7]],
        dig: [['snow', 1.1, 0.7]],
        break: [['snow', 0.75, 1.1]],
        place: [
            ['snow', 0.9, 0.8],
            ['soft', 1, 0.4],
        ],
    },
    cloth: {
        step: [['carpet', 1, 0.8]],
        dig: [['carpet', 0.9, 0.8]],
        break: [
            ['carpet', 0.7, 1],
            ['sleeve', 0.9, 0.6],
        ],
        place: [
            ['carpet', 0.8, 0.8],
            ['soft', 1, 0.5],
        ],
    },
};

// ---------- звуки игры ----------
const under = (feet: Place) =>
    solid.get(key(Math.round(feet.x), Math.round(feet.y - 0.6), Math.round(feet.z)));

export function playStep(feet: Place, own = false) {
    const type = under(feet);
    const out = output(own ? undefined : feet);
    if (out && type !== undefined) play(out, VOICES[materialOf(type)].step, own ? 0.4 : 0.7);
}

export function playLand(feet: Place, speed: number) {
    const out = output();
    if (!out) return;
    const power = Math.min(speed / 18, 1);
    sample(out, ['thud', 1, 0.7], power);
    const type = under(feet);
    if (type !== undefined) play(out, VOICES[materialOf(type)].step, 0.8 * power);
}

export function playDig(at: Place, type: number) {
    const out = output(at);
    if (out) play(out, VOICES[materialOf(type)].dig, 0.7);
}

export function playBreak(at: Place, type: number) {
    const out = output(at);
    if (out) play(out, VOICES[materialOf(type)].break);
}

export function playPlace(at: Place, type: number) {
    const out = output(at);
    if (out) play(out, VOICES[materialOf(type)].place, 0.9);
}

export function playSwing(at?: Place) {
    const out = output(at);
    if (out) sample(out, ['sleeve', 1.5, 0.35]);
}

// удар по игроку: рукой глухо, палкой с деревянным стуком
export function playHit(at: Place | undefined, power: number) {
    const out = output(at);
    if (!out) return;
    if (power <= 1) return sample(out, ['punch', 1, 1]);
    play(out, [
        ['bat', 0.95, 1.1],
        ['punch', 0.85, 0.7],
    ]);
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
