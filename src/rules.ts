// правила, общие для сервера и клиента

// запас действий: каждый блок тратит 1, запас сам восстанавливается
export const ENERGY_MAX = 20;
export const ENERGY_PER_SEC = 2;

export const refill = (value: number, seconds: number) =>
    Math.min(ENERGY_MAX, value + Math.max(0, seconds) * ENERGY_PER_SEC);
