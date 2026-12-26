import { BLOCK_TYPES } from './world';
import { BLOCK_ICONS } from './textures';

export function Hotbar({ selected }: { selected: number }) {
    return (
        <div
            style={{
                position: 'absolute',
                bottom: 20,
                left: '50%',
                transform: 'translateX(-50%)',
                display: 'flex',
                gap: 4,
                padding: 4,
                background: 'rgba(0,0,0,0.45)',
                pointerEvents: 'none',
            }}
        >
            {BLOCK_TYPES.map((b, i) => (
                <div
                    key={b.name}
                    style={{
                        width: 44,
                        height: 44,
                        position: 'relative',
                        backgroundImage: `url(${BLOCK_ICONS[i]})`,
                        backgroundSize: 'cover',
                        backgroundOrigin: 'border-box',
                        imageRendering: 'pixelated',
                        border: i === selected ? '4px solid white' : '4px solid rgba(0,0,0,0.35)',
                    }}
                >
                    <span
                        style={{
                            position: 'absolute',
                            top: 1,
                            left: 3,
                            color: 'white',
                            font: 'bold 12px monospace',
                            textShadow: '1px 1px 0 black',
                        }}
                    >
                        {i + 1}
                    </span>
                </div>
            ))}
        </div>
    );
}
