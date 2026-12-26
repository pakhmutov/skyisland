import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group, MathUtils, Quaternion } from 'three';
import { getSettings } from './settings';
import { motion, myHandSwing } from './swing';
import { blockGeometry, createBlockMaterial } from './textures';

// depthTest выключен, чтобы рука с блоком не протыкали стены
const blockMaterial = createBlockMaterial();
blockMaterial.depthTest = false;
blockMaterial.transparent = true;

// своя рука с выбранным блоком в углу экрана
export function Hand({ selected }: { selected: number }) {
    const root = useRef<Group>(null);
    const arm = useRef<Group>(null);
    const lag = useRef(new Quaternion());
    const equip = useRef({ block: selected, down: 0 });

    useFrame(({ camera }, delta) => {
        // рука чуть отстаёт от взгляда, поэтому чувствуется её вес
        lag.current.slerp(camera.quaternion, 1 - Math.exp(-28 * delta));
        root.current!.position.copy(camera.position);
        root.current!.quaternion.copy(lag.current);

        // сменили блок: рука ныряет вниз и возвращается с новым
        const e = equip.current;
        if (e.block !== selected) {
            e.block = selected;
            e.down = 1;
        }
        e.down = MathUtils.damp(e.down, 0, 12, delta);

        const s = myHandSwing();
        const bob = getSettings().bob ? motion.amp : 0;
        const x = Math.cos(motion.phase) * 0.035 * bob;
        const y = -Math.abs(Math.sin(motion.phase)) * 0.045 * bob;
        const air = MathUtils.clamp(motion.vy * 0.008, -0.08, 0.06); // в прыжке рука проседает
        arm.current!.position.set(
            0.55 + x - s * 0.25,
            -0.5 + y - air - e.down * 0.5 + s * 0.12,
            -0.75 - s * 0.2,
        );
        arm.current!.rotation.set(-1.1 - s * 0.5, 0.35, s * 0.4);
    });

    return (
        <group ref={root}>
            <group ref={arm}>
                <mesh renderOrder={10} frustumCulled={false}>
                    <boxGeometry args={[0.18, 0.75, 0.18]} />
                    <meshLambertMaterial color="#e0a878" depthTest={false} transparent />
                </mesh>
                <mesh
                    renderOrder={11}
                    frustumCulled={false}
                    geometry={blockGeometry(selected)}
                    material={blockMaterial}
                    position={[-0.02, 0.42, 0.06]}
                    rotation={[1.1, 0.5, 0]}
                    scale={0.3}
                />
            </group>
        </group>
    );
}
