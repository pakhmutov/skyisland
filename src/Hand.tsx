import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group } from 'three';
import { myHandSwing } from './swing';

// своя рука в углу экрана
export function Hand() {
    const root = useRef<Group>(null);
    const arm = useRef<Group>(null);

    useFrame(({ camera }) => {
        root.current!.position.copy(camera.position);
        root.current!.quaternion.copy(camera.quaternion);
        const s = myHandSwing();
        arm.current!.position.set(0.55 - s * 0.25, -0.5 + s * 0.12, -0.75 - s * 0.2);
        arm.current!.rotation.set(-1.1 - s * 0.5, 0.35, s * 0.4);
    });

    return (
        <group ref={root}>
            <group ref={arm}>
                {/* depthTest выключен, чтобы рука не протыкала блоки */}
                <mesh renderOrder={10} frustumCulled={false}>
                    <boxGeometry args={[0.2, 0.75, 0.2]} />
                    <meshLambertMaterial color="#e0a878" depthTest={false} transparent />
                </mesh>
            </group>
        </group>
    );
}
