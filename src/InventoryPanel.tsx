import { useEffect, useSyncExternalStore, type CSSProperties } from 'react';
import { ItemIcon } from './ItemIcon';
import { isPlaying, isTouch, subscribePlaying } from './input';
import {
    ITEMS,
    closeInventory,
    getInventory,
    itemName,
    openInventory,
    putItem,
    selectSlot,
    subscribeInventory,
} from './inventory';
import { getSession, subscribe } from './net';
import { EMPTY } from './rules';

const cell: CSSProperties = {
    aspectRatio: '1',
    minWidth: 0,
    padding: 4,
    borderWidth: 2,
    borderStyle: 'solid',
    borderColor: '#1d1f27',
    background: '#4a4e5c',
    color: '#c9cdd8',
    font: '11px monospace',
    cursor: 'pointer',
};
const grid: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(9, minmax(0, 1fr))',
    gap: 3,
};

// окно со всеми предметами: выбираешь ячейку внизу и кликаешь, что в неё положить
export function InventoryPanel() {
    const { slots, selected, open } = useSyncExternalStore(subscribeInventory, getInventory);
    const playing = useSyncExternalStore(subscribePlaying, isPlaying);
    const session = useSyncExternalStore(subscribe, getSession);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const { open } = getInventory();
            if (e.code === 'KeyE' && !e.repeat) {
                if (open) closeInventory();
                else if (isPlaying()) openInventory();
            }
            if (e.code === 'Escape' && open) closeInventory();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    // персонажа забрала другая вкладка или игру поставили на паузу
    if (!open || session !== 'playing' || (isTouch && !playing)) return null;

    return (
        <div
            onClick={closeInventory}
            style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                overflowY: 'auto',
                background: 'rgba(0,0,0,0.5)',
                color: 'white',
                font: '14px monospace',
            }}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                style={{
                    margin: 'auto',
                    boxSizing: 'border-box',
                    width: 'min(500px, 96vw)',
                    padding: 12,
                    display: 'grid',
                    gap: 10,
                    background: '#2f323d',
                    border: '3px solid #15161c',
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <b>Inventory</b>
                    <button
                        onClick={closeInventory}
                        aria-label="Close"
                        style={{ all: 'unset', cursor: 'pointer', padding: '0 8px' }}
                    >
                        ✕
                    </button>
                </div>
                <div style={grid}>
                    {ITEMS.map((item) => (
                        <button
                            key={item}
                            title={itemName(item)}
                            aria-label={itemName(item)}
                            style={cell}
                            onClick={() => putItem(item)}
                        >
                            {item === EMPTY ? 'hand' : <ItemIcon item={item} />}
                        </button>
                    ))}
                </div>
                <span style={{ color: '#c9cdd8', fontSize: 12 }}>
                    Pick a slot below, then an item above. Selected: {itemName(slots[selected])}
                </span>
                <div style={grid}>
                    {slots.map((item, i) => (
                        <button
                            key={i}
                            aria-label={`Slot ${i + 1}: ${itemName(item)}`}
                            style={{ ...cell, borderColor: i === selected ? 'white' : '#1d1f27' }}
                            onClick={() => selectSlot(i)}
                        >
                            <ItemIcon item={item} />
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
