import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
    BackSide,
    Color,
    DirectionalLight,
    Fog,
    Group,
    HemisphereLight,
    InstancedMesh,
    MathUtils,
    Mesh,
    MeshLambertMaterial,
    Object3D,
    PointsMaterial,
    Vector3,
} from 'three';
import { serverNow } from './net';
import { isTouch } from './input';
import { playerPos } from './world';

const CYCLE = 10 * 60; // полные сутки, секунд
const DAY_PART = 0.7; // день длиннее ночи

// ?time=0.68 в адресе замораживает время, удобно настраивать закат
const frozen = new URLSearchParams(location.search).get('time');

// угол солнца: 0 рассвет, PI/2 полдень, PI закат, дальше ночь
function sunAngle(now: number) {
    const phase = frozen !== null ? Number(frozen) : (now % CYCLE) / CYCLE;
    return phase < DAY_PART
        ? (phase / DAY_PART) * Math.PI
        : Math.PI + ((phase - DAY_PART) / (1 - DAY_PART)) * Math.PI;
}

const TOP_DAY = new Color('#4f94f5'),
    TOP_NIGHT = new Color('#04060f');
const LOW_DAY = new Color('#b9dcff'),
    LOW_NIGHT = new Color('#101a38');
const SUNSET = new Color('#ff7a3c');
const SUN_WHITE = new Color('#fff6e0'),
    SUN_ORANGE = new Color('#ff9550'),
    MOON = new Color('#8ea6ff');
const AMBIENT_DAY = new Color('#dcebff'),
    AMBIENT_NIGHT = new Color('#5a6cab');

// ---------- купол неба ----------
const uniforms = {
    top: { value: new Color() },
    low: { value: new Color() },
    glowColor: { value: SUNSET },
    glow: { value: 0 },
    sun: { value: new Vector3() },
};
const vertexShader = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const fragmentShader = `
  uniform vec3 top, low, glowColor, sun;
  uniform float glow;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 color = mix(low, top, smoothstep(0.0, 0.55, d.y));
    // зарево у горизонта с той стороны, где солнце
    float side = pow(max(dot(d, sun), 0.0), 3.0);
    float band = 1.0 - smoothstep(0.0, 0.5, abs(d.y));
    color = mix(color, glowColor, side * band * glow);
    // ближе к солнцу оранжевый переходит в жёлтый
    color = mix(color, vec3(1.0, 0.62, 0.12), pow(max(dot(d, sun), 0.0), 14.0) * glow * 0.85);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }`;

// ---------- звёзды ----------
const STARS = new Float32Array(700 * 3);
for (let i = 0; i < STARS.length; i += 3) {
    const p = new Vector3().randomDirection().multiplyScalar(400);
    STARS.set([p.x, p.y, p.z], i);
}

// ---------- облака ----------
const CELL = 12,
    GRID = 32,
    SPAN = CELL * GRID;
const CLOUDS: [number, number][] = [];
for (let x = 0; x < GRID; x++)
    for (let z = 0; z < GRID; z++) {
        // синусы с целым числом волн, чтобы края узора сходились
        const u = (x / GRID) * Math.PI * 2,
            v = (z / GRID) * Math.PI * 2;
        const n =
            Math.sin(u * 3 + Math.sin(v * 2) * 2) +
            Math.sin(v * 4 + Math.cos(u * 2) * 2) +
            Math.sin(u * 7 + v * 5) * 0.6;
        if (n > 0.9) CLOUDS.push([x, z]);
    }

function Clouds() {
    const group = useRef<Group>(null);
    const mesh = useRef<InstancedMesh>(null);
    const material = useRef<MeshLambertMaterial>(null);

    useLayoutEffect(() => {
        const dummy = new Object3D();
        let i = 0;
        // узор дважды подряд, чтобы облака плыли бесконечно
        for (const copy of [-1.5, -0.5])
            for (const [x, z] of CLOUDS) {
                dummy.position.set(copy * SPAN + x * CELL, 0, z * CELL - SPAN / 2);
                dummy.updateMatrix();
                mesh.current!.setMatrixAt(i++, dummy.matrix);
            }
        mesh.current!.instanceMatrix.needsUpdate = true;
        mesh.current!.computeBoundingSphere();
    }, []);

    useFrame(() => {
        group.current!.position.x = (serverNow() * 1.5) % SPAN;
        // подсвечиваем облака цветом горизонта, чтобы снизу не были серыми
        material.current!.emissive.copy(uniforms.low.value);
    });

    return (
        <group ref={group} position={[0, 38, 0]}>
            <instancedMesh ref={mesh} args={[undefined, undefined, CLOUDS.length * 2]}>
                <boxGeometry args={[CELL, 4, CELL]} />
                <meshLambertMaterial ref={material} color="#ffffff" emissiveIntensity={0.5} />
            </instancedMesh>
        </group>
    );
}

export function Sky() {
    const fog = useRef<Fog>(null);
    const light = useRef<DirectionalLight>(null);
    const ambient = useRef<HemisphereLight>(null);
    const dome = useRef<Group>(null);
    const orbit = useRef<Group>(null);
    const sunMesh = useRef<Mesh>(null);
    const moonMesh = useRef<Mesh>(null);
    const stars = useRef<PointsMaterial>(null);

    useFrame(({ camera }) => {
        const a = sunAngle(serverNow());
        const height = Math.sin(a);
        const sun = uniforms.sun.value.set(Math.cos(a), height, 0.25).normalize();

        const day = MathUtils.smoothstep(height, -0.18, 0.25);
        const sunset = 1 - MathUtils.smoothstep(Math.abs(height), 0.05, 0.4);

        // небо и туман одного цвета, поэтому даль растворяется в горизонте
        uniforms.top.value.lerpColors(TOP_NIGHT, TOP_DAY, day);
        uniforms.low.value.lerpColors(LOW_NIGHT, LOW_DAY, day).lerp(SUNSET, sunset * 0.3);
        uniforms.glow.value = sunset;
        fog.current!.color.copy(uniforms.low.value);

        // одна лампа: днём это солнце, ночью луна
        const l = light.current!;
        const isDay = height > 0;
        if (isDay) {
            l.color.lerpColors(SUN_WHITE, SUN_ORANGE, sunset);
            l.intensity = MathUtils.smoothstep(height, 0, 0.2) * 2.4;
        } else {
            l.color.copy(MOON);
            l.intensity = MathUtils.smoothstep(-height, 0, 0.2) * 0.9;
        }
        // тени считаем только вокруг игрока
        l.target.position.copy(playerPos).round();
        l.target.updateMatrixWorld();
        l.position.copy(l.target.position).addScaledVector(sun, isDay ? 80 : -80);

        ambient.current!.color.lerpColors(AMBIENT_NIGHT, AMBIENT_DAY, day);
        ambient.current!.intensity = MathUtils.lerp(1.2, 1.5, day);

        // небо едет вместе с камерой, до него нельзя дойти
        dome.current!.position.copy(camera.position);
        orbit.current!.rotation.z = a;
        sunMesh.current!.position.copy(sun).multiplyScalar(380);
        sunMesh.current!.lookAt(camera.position);
        moonMesh.current!.position.copy(sun).multiplyScalar(-380);
        moonMesh.current!.lookAt(camera.position);
        stars.current!.opacity = 1 - MathUtils.smoothstep(height, -0.25, 0.05);
    });

    return (
        <>
            <fog ref={fog} attach="fog" args={['#ffffff', 50, 170]} />
            <hemisphereLight ref={ambient} groundColor="#6b6459" />
            <directionalLight
                ref={light}
                castShadow
                shadow-mapSize={isTouch ? [1024, 1024] : [2048, 2048]}
                shadow-bias={-0.0005}
                shadow-normalBias={0.05}
            >
                <orthographicCamera attach="shadow-camera" args={[-45, 45, 45, -45, 1, 180]} />
            </directionalLight>

            <group ref={dome}>
                <mesh renderOrder={-3} frustumCulled={false}>
                    <sphereGeometry args={[450, 32, 32]} />
                    <shaderMaterial
                        args={[{ uniforms, vertexShader, fragmentShader }]}
                        side={BackSide}
                        depthWrite={false}
                    />
                </mesh>
                <group ref={orbit}>
                    <points renderOrder={-2} frustumCulled={false}>
                        <bufferGeometry>
                            <bufferAttribute attach="attributes-position" args={[STARS, 3]} />
                        </bufferGeometry>
                        <pointsMaterial
                            ref={stars}
                            color="#fff"
                            size={2}
                            sizeAttenuation={false}
                            transparent
                            fog={false}
                            depthWrite={false}
                        />
                    </points>
                </group>
                <mesh ref={sunMesh} renderOrder={-1}>
                    <planeGeometry args={[60, 60]} />
                    <meshBasicMaterial color="#fff3b0" fog={false} transparent depthWrite={false} />
                </mesh>
                <mesh ref={moonMesh} renderOrder={-1}>
                    <planeGeometry args={[40, 40]} />
                    <meshBasicMaterial color="#dfe6f5" fog={false} transparent depthWrite={false} />
                </mesh>
            </group>

            <Clouds />
        </>
    );
}
