import { EMPTY, STICK } from './rules';
import { BLOCK_ICONS, STICK_ICON } from './textures';

export function ItemIcon({ item }: { item: number }) {
    if (item === EMPTY) return null;
    return (
        <img
            src={item === STICK ? STICK_ICON : BLOCK_ICONS[item]}
            alt=""
            draggable={false}
            style={{ width: '100%', height: '100%', imageRendering: 'pixelated', display: 'block' }}
        />
    );
}
