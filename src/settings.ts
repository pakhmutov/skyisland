export type Settings = { fov: number; mouse: number; bob: boolean; volume: number };

const DEFAULTS: Settings = {
    fov: 75,
    mouse: 1,
    volume: 0.6,
    // кого укачивает, у того покачивание сразу выключено
    bob: !matchMedia('(prefers-reduced-motion: reduce)').matches,
};

function load(): Settings {
    try {
        const saved = JSON.parse(localStorage.getItem('settings') ?? '{}');
        return {
            fov: Number.isFinite(saved.fov) ? saved.fov : DEFAULTS.fov,
            mouse: Number.isFinite(saved.mouse) ? saved.mouse : DEFAULTS.mouse,
            volume: Number.isFinite(saved.volume) ? saved.volume : DEFAULTS.volume,
            bob: typeof saved.bob === 'boolean' ? saved.bob : DEFAULTS.bob,
        };
    } catch {
        return DEFAULTS;
    }
}

let settings = load();
const listeners = new Set<() => void>();

export const getSettings = () => settings;
export const subscribeSettings = (fn: () => void) => {
    listeners.add(fn);
    return () => {
        listeners.delete(fn);
    };
};

export function changeSettings(patch: Partial<Settings>) {
    settings = { ...settings, ...patch };
    try {
        localStorage.setItem('settings', JSON.stringify(settings));
    } catch {
        // приватное окно: настройки проживут до перезагрузки
    }
    listeners.forEach((fn) => fn());
}
