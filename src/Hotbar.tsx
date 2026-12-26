import { useSyncExternalStore, type CSSProperties } from 'react';
import { ItemIcon } from './ItemIcon';
import { isTouch } from './input';
import { getInventory, itemName, openInventory, selectSlot, subscribeInventory } from './inventory';

// ячейки ужимаются, чтобы девять штук влезли и в телефон
const slot: CSSProperties = {
    width: 'min(44px, 8vw)',
    height: 'min(44px, 8vw)',
    boxSizing: 'border-box',
    padding: 3,
    position: 'relative',
    borderWidth: 3,
    borderStyle: 'solid',
    borderColor: 'rgba(0,0,0,0.35)',
    background: 'rgba(255,255,255,0.12)',
};

export function Hotbar() {
    const { slots, selected } = useSyncExternalStore(subscribeInventory, getInventory);
    const name = itemName(slots[selected]);

    return (
        <div
            style={{
                position: 'absolute',
                bottom: 'calc(12px + env(safe-area-inset-bottom))',
                left: '50%',
                transform: 'translateX(-50%)',
                pointerEvents: isTouch ? 'auto' : 'none', // на телефоне выбираем тапом
                touchAction: 'none',
                color: 'white',
                font: 'bold 12px monospace',
                textShadow: '1px 1px 0 black',
            }}
        >
            {/* key перезапускает анимацию: название показывается и гаснет */}
            <div key={`${selected}${name}`} className="item-name">
                {name}
            </div>
            <div style={{ display: 'flex', gap: 2, padding: 3, background: 'rgba(0,0,0,0.45)' }}>
                {slots.map((item, i) => (
                    <div
                        key={i}
                        data-testid={`slot-${i}`}
                        onPointerDown={() => selectSlot(i)}
                        style={{
                            ...slot,
                            borderColor: i === selected ? 'white' : 'rgba(0,0,0,0.35)',
                        }}
                    >
                        <ItemIcon item={item} />
                        {!isTouch && (
                            <span style={{ position: 'absolute', top: 0, left: 2 }}>{i + 1}</span>
                        )}
                    </div>
                ))}
                {isTouch && (
                    <button
                        aria-label="Inventory"
                        onClick={openInventory}
                        style={{ ...slot, color: 'white', font: 'bold 16px monospace', padding: 0 }}
                    >
                        …
                    </button>
                )}
            </div>
        </div>
    );
}
