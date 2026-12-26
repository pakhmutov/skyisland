import { BLOCK_TYPES } from './world';

export function Hotbar({ selected }: { selected: number }) {
    return (
        <div
            style={{
                position: 'absolute',
                bottom: 20,
                left: '50%',
                transform: 'translateX(-50%)',
                display: 'flex',
                gap: 6,
                padding: 6,
                background: 'rgba(0,0,0,0.4)',
                borderRadius: 6,
            }}
        >
            {BLOCK_TYPES.map((b, i) => (
                <div
                    key={b.name}
                    style={{
                        width: 48,
                        height: 48,
                        background: b.color,
                        border: i === selected ? '3px solid white' : '3px solid transparent',
                        borderRadius: 4,
                        position: 'relative',
                    }}
                >
                    <span
                        style={{
                            position: 'absolute',
                            top: 2,
                            left: 4,
                            color: 'white',
                            fontSize: 12,
                            textShadow: '0 0 2px black',
                        }}
                    >
                        {i + 1}
                    </span>
                </div>
            ))}
        </div>
    );
}
