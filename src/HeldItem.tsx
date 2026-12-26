import { EMPTY, STICK } from './rules';
import { blockGeometry, createBlockMaterial } from './textures';

const material = createBlockMaterial();
// для своей руки: рисуем поверх мира, чтобы не протыкала стены
const overlayMaterial = createBlockMaterial();
overlayMaterial.depthTest = false;
overlayMaterial.transparent = true;

// предмет в руке. Палка растёт вверх по оси y от места хвата
export function HeldItem({ item, overlay = false }: { item: number; overlay?: boolean }) {
    if (item === EMPTY) return null;
    if (item !== STICK)
        return (
            <mesh
                castShadow={!overlay}
                renderOrder={overlay ? 12 : 0}
                frustumCulled={!overlay}
                geometry={blockGeometry(item)}
                material={overlay ? overlayMaterial : material}
            />
        );
    return (
        <>
            {[
                { y: 0.1, size: [0.06, 0.4, 0.06] as const, color: '#4c3322' },
                { y: 0.62, size: [0.1, 0.64, 0.1] as const, color: '#a87a48' },
            ].map(({ y, size, color }, i) => (
                <mesh
                    key={y}
                    castShadow={!overlay}
                    renderOrder={overlay ? 12 + i : 0}
                    frustumCulled={!overlay}
                    position={[0, y, 0]}
                >
                    <boxGeometry args={[...size]} />
                    <meshLambertMaterial color={color} depthTest={!overlay} transparent={overlay} />
                </mesh>
            ))}
        </>
    );
}
