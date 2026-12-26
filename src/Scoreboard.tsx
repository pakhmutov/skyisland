import { useEffect, useState, useSyncExternalStore } from 'react';
import { getHill, getMyId, getWinner, subscribeHill } from './net';

const TOP = 5;
const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;

// таблица «короля горы» и имя победителя после отката острова
export function Scoreboard() {
    const { king, fight, scores } = useSyncExternalStore(subscribeHill, getHill);
    const me = getMyId();
    const mine = scores.findIndex((s) => s.id === me);
    const rows = scores.slice(0, TOP).map((s, i) => ({ ...s, place: i + 1 }));
    if (mine >= TOP) rows.push({ ...scores[mine], place: mine + 1 });

    const status = fight
        ? 'Fight! Nobody scores'
        : king === null
          ? 'The hill is free'
          : king === me
            ? 'You hold the hill!'
            : `${scores.find((s) => s.id === king)?.name ?? 'Someone'} holds the hill`;

    return (
        <>
            <div
                style={{
                    position: 'absolute',
                    top: 12,
                    left: 'calc(12px + env(safe-area-inset-left))',
                    width: 'min(210px, 27vw)',
                    padding: 8,
                    boxSizing: 'border-box',
                    background: 'rgba(0,0,0,0.45)',
                    color: 'white',
                    font: '12px monospace',
                    pointerEvents: 'none',
                }}
            >
                <b>King of the hill</b>
                <div
                    style={{
                        margin: '4px 0',
                        color: fight ? '#ff9184' : king === me ? '#ffd766' : '#c9d3ea',
                    }}
                >
                    {status}
                </div>
                {rows.map((s) => (
                    <div
                        key={s.id}
                        style={{
                            display: 'flex',
                            gap: 6,
                            fontWeight: s.id === me ? 'bold' : 'normal',
                            color: s.id === me ? '#ffd766' : 'white',
                        }}
                    >
                        <span>{s.place}</span>
                        <span
                            style={{
                                flex: 1,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                            }}
                        >
                            {s.name}
                        </span>
                        <span>{time(s.score)}</span>
                    </div>
                ))}
            </div>
            <Winner />
        </>
    );
}

function Winner() {
    const winner = useSyncExternalStore(subscribeHill, getWinner);
    const [seen, setSeen] = useState(winner);
    useEffect(() => {
        if (!winner) return;
        const timer = setTimeout(() => setSeen(winner), 9000);
        return () => clearTimeout(timer);
    }, [winner]);
    if (!winner || winner === seen) return null;

    return (
        <div
            style={{
                position: 'absolute',
                top: '24%',
                left: '50%',
                transform: 'translateX(-50%)',
                padding: '14px 22px',
                background: 'rgba(0,0,0,0.65)',
                color: '#ffd766',
                font: 'bold 22px monospace',
                textAlign: 'center',
                pointerEvents: 'none',
            }}
        >
            👑 {winner.name} wins the round
            <div style={{ color: 'white', fontSize: 14, marginTop: 6 }}>
                {time(winner.score)} on the hill. The island is fresh again!
            </div>
        </div>
    );
}
