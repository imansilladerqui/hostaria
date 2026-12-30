/** La cuota de hostar.ia: 3 € por habitación y mes, con un mínimo. En euros, sin IVA. */
export const PRICE_PER_ROOM = 3;
export const MINIMUM_FEE = 25;

export const monthlyFee = (rooms: number) => Math.max(MINIMUM_FEE, rooms * PRICE_PER_ROOM);
