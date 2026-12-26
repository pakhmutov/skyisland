import { useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import { digs, getHill, getMyId, getResetAt, onMessage, remotes, serverNow } from './net';
import { isPlaying } from './input';
import {
    moveEar,
    playBreak,
    playCrowned,
    playDig,
    playHit,
    playLost,
    playPlace,
    playRoundEnd,
    playSwing,
    playTick,
} from './sound';
import { key, solid } from './world';

// слушает, что происходит в мире, и озвучивает. Свои шаги и взмахи звучат там, где случаются
export function Sounds() {
    useFrame(({ camera }) => {
        moveEar(camera.position, new Vector3(1, 0, 0).applyQuaternion(camera.quaternion));
    });

    useEffect(
        () =>
            // сообщение приходит сюда раньше, чем изменит мир, поэтому ещё виден сломанный блок
            onMessage((m) => {
                const me = getMyId();
                if (m.t === 'block') {
                    const [x, y, z, type] = m.edit;
                    const old = solid.get(key(x, y, z));
                    if (type !== null) playPlace({ x, y, z }, type);
                    else if (old !== undefined) playBreak({ x, y, z }, old);
                }
                if (m.t === 'swing' && m.id !== me) {
                    const dig = digs.get(m.id);
                    const type = dig && solid.get(key(dig.x, dig.y, dig.z));
                    if (dig && type !== undefined) playDig(dig, type);
                    else playSwing(remotes.get(m.id));
                }
                if (m.t === 'hit') {
                    if (m.id === me) playHit(undefined, m.power);
                    else if (remotes.has(m.id)) playHit(remotes.get(m.id), m.power);
                }
                if (m.t === 'hill' && m.king !== getHill().king) {
                    if (m.king === me) playCrowned();
                    else if (getHill().king === me && m.king !== null) playLost();
                }
                if (m.t === 'reset') playRoundEnd();
            }),
        [],
    );

    // обратный отсчёт последних пяти секунд
    useEffect(() => {
        let last = 0;
        const timer = setInterval(() => {
            const left = Math.ceil(getResetAt() / 1000 - serverNow());
            if (left !== last && left > 0 && left <= 5 && isPlaying()) playTick();
            last = left;
        }, 100);
        return () => clearInterval(timer);
    }, []);

    return null;
}
