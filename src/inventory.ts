import { isTouch, stopPlaying } from './input';
import { EMPTY, STICK } from './rules';
import { BLOCK_TYPES } from './world';

export const SLOTS = 9;

// всё, что можно взять: блоки, палка и пустая рука
export const ITEMS = [STICK, EMPTY, ...BLOCK_TYPES.keys()];
export const itemName = (item: number) =>
    item === STICK ? 'Stick' : item === EMPTY ? 'Empty hand' : BLOCK_TYPES[item].name;

type State = { slots: number[]; selected: number; open: boolean };

function loadSlots() {
    try {
        const saved = JSON.parse(localStorage.getItem('slots') ?? 'null');
        if (Array.isArray(saved) && saved.length === SLOTS && saved.every((i) => ITEMS.includes(i)))
            return saved as number[];
    } catch {
        // нет сохранённого или приватное окно
    }
    return [STICK, 0, 1, 2, 6, 3, 8, 5, EMPTY];
}

let state: State = { slots: loadSlots(), selected: 1, open: false };
const listeners = new Set<() => void>();
export const getInventory = () => state;
export const subscribeInventory = (fn: () => void) => {
    listeners.add(fn);
    return () => {
        listeners.delete(fn);
    };
};
function update(patch: Partial<State>) {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
}

export const heldItem = () => state.slots[state.selected];
export const selectSlot = (selected: number) => update({ selected });

// кладём предмет в выбранную ячейку
export function putItem(item: number) {
    const slots = state.slots.with(state.selected, item);
    update({ slots });
    try {
        localStorage.setItem('slots', JSON.stringify(slots));
    } catch {
        // приватное окно: просто не запомним
    }
}

export function openInventory() {
    update({ open: true });
    if (!isTouch) stopPlaying(); // отпускаем мышку, чтобы ей можно было выбирать
}

export function closeInventory() {
    if (!state.open) return;
    update({ open: false });
    // возвращаем мышку в игру. Если браузер не даст, останется обычная пауза
    if (!isTouch) document.getElementById('relock')?.click();
}
