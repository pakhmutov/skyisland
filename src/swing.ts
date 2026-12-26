// как мы движемся: пишет Player, читает Hand
export const motion = { phase: 0, amp: 0, vy: 0 };

const SWING_MS = 260;

let last = -Infinity;
export const swingHand = () => {
    last = performance.now();
};

// насколько рука поднята для удара: 0, вверх и обратно к 0
export function swingAngle(at = -Infinity) {
    const t = (performance.now() - at) / SWING_MS;
    return t < 1 ? Math.sin(t * Math.PI) * 1.6 : 0;
}
export const myHandSwing = () => swingAngle(last) / 1.6;
