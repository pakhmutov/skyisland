// правила, общие для сервера и клиента

// ставить можно не чаще двух блоков в секунду
export const PLACE_EVERY = 500; // мс

// что в руке: номер блока из BLOCK_TYPES или одно из этих значений
export const EMPTY = -1;
export const STICK = -2;

// толчок: как сильно и как часто, мс
export const HAND_PUSH = { power: 1, every: 400 };
export const STICK_PUSH = { power: 2, every: 700 };
export const pushOf = (item: number) => (item === STICK ? STICK_PUSH : HAND_PUSH);
