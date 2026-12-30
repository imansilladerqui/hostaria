import { addDays, type DailyRate, eachDate, type IsoDate, type Planning } from "@hostaria/shared";
import { fitsIn } from "@/features/planning/building";
import type { NightRun } from "@/features/rates/ratesForms";
import { nightRuns, occupancyLookup } from "@/features/rates/ratesForms";

/**
 * El motor de «hostar.ia propone», en funciones puras. Hoy son reglas fijas y explicables:
 * mira el planning y los precios y prepara el trabajo, sin gastar ni una consulta a la IA.
 * Una propuesta nunca guarda nada: solo dice qué cambiaría.
 */

/** Cuántos días mira cada regla. */
const ASSIGN_DAYS = 7;
const PRICE_GAP_DAYS = 30;
const DEMAND_DAYS = 14;
/** A partir de esta ocupación, una noche con habitaciones libres se puede vender más cara. */
const HIGH_DEMAND = 0.85;
const DEMAND_RAISE = 0.1;

export type Assignment = {
  reservationId: string;
  code: string;
  guestName: string;
  typeCode: string;
  checkIn: IsoDate;
  checkOut: IsoDate;
  roomId: string;
  roomNumber: string;
};

/**
 * Asignar habitación a las llegadas de los próximos días que no la tienen. Por orden de
 * llegada, cada una a la primera habitación de su tipo libre todas sus noches. Las ya
 * propuestas cuentan como ocupadas, para no dar la misma habitación a dos reservas.
 * Mismo tipo: el precio no cambia.
 */
export const proposeAssignments = (planning: Planning, today: IsoDate): Assignment[] => {
  const last = addDays(today, ASSIGN_DAYS - 1);
  const live = planning.reservations.filter((reservation) => reservation.status !== "cancelled");
  const byRoom = new Map<string, { id: string; checkIn: IsoDate; checkOut: IsoDate }[]>();
  for (const reservation of live)
    if (reservation.roomId)
      byRoom.set(reservation.roomId, [...(byRoom.get(reservation.roomId) ?? []), reservation]);

  const waiting = live
    .filter(
      (reservation) =>
        reservation.status === "confirmed" &&
        reservation.roomId === null &&
        reservation.checkIn >= today &&
        reservation.checkIn <= last,
    )
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn) || a.code.localeCompare(b.code));

  const proposals: Assignment[] = [];
  for (const reservation of waiting) {
    const type = planning.roomTypes.find((candidate) => candidate.id === reservation.roomTypeId);
    const room = type?.rooms.find((candidate) =>
      fitsIn((byRoom.get(candidate.id) ?? []) as Parameters<typeof fitsIn>[0], reservation),
    );
    if (!type || !room) continue;
    byRoom.set(room.id, [...(byRoom.get(room.id) ?? []), reservation]);
    proposals.push({
      reservationId: reservation.id,
      code: reservation.code,
      guestName: reservation.guestName,
      typeCode: type.code,
      checkIn: reservation.checkIn,
      checkOut: reservation.checkOut,
      roomId: room.id,
      roomNumber: room.number,
    });
  }
  return proposals;
};

export type PriceChange = {
  ratePlanId: string;
  roomTypeId: string;
  date: IsoDate;
  minStay: number;
  /** El precio de ahora; null si la noche no tiene. */
  fromCents: number | null;
  toCents: number;
};

type Catalog = {
  plans: { id: string; code: string; active: boolean }[];
  types: { id: string; code: string; active: boolean }[];
};

const rateKey = (planId: string, typeId: string, date: IsoDate) => `${planId}|${typeId}|${date}`;
const indexRates = (rates: DailyRate[]) =>
  new Map(rates.map((rate) => [rateKey(rate.ratePlanId, rate.roomTypeId, rate.date), rate]));

/**
 * Noches sin precio en los próximos 30 días (plan activo × tipo activo). Propone el precio de
 * la misma noche de la semana anterior, y si tampoco lo hay, el de dos, tres o cuatro semanas
 * antes. Si no encuentra ninguno, no inventa: esa noche queda para hacerla a mano.
 */
export const proposePriceGaps = (
  rates: DailyRate[],
  catalog: Catalog,
  today: IsoDate,
): PriceChange[] => {
  const byKey = indexRates(rates);
  const changes: PriceChange[] = [];
  for (const plan of catalog.plans.filter((candidate) => candidate.active))
    for (const type of catalog.types.filter((candidate) => candidate.active))
      for (const date of eachDate(today, addDays(today, PRICE_GAP_DAYS - 1))) {
        if (byKey.has(rateKey(plan.id, type.id, date))) continue;
        const reference = [7, 14, 21, 28]
          .map((days) => byKey.get(rateKey(plan.id, type.id, addDays(date, -days))))
          .find(Boolean);
        if (!reference) continue;
        changes.push({
          ratePlanId: plan.id,
          roomTypeId: type.id,
          date,
          minStay: reference.minStay,
          fromCents: null,
          toCents: reference.amountCents,
        });
      }
  return changes;
};

/**
 * Noches de los próximos 14 días casi llenas (≥ 85 %) que aún tienen habitaciones libres:
 * propone subir un 10 % (redondeado al euro) en los planes activos. Las reservas ya hechas
 * no cambian de precio.
 */
export const proposeDemandPrices = (
  planning: Planning,
  rates: DailyRate[],
  catalog: Catalog,
  today: IsoDate,
): PriceChange[] => {
  const occupancyOf = occupancyLookup(planning);
  const byKey = indexRates(rates);
  const changes: PriceChange[] = [];
  for (const type of planning.roomTypes)
    for (const night of type.free) {
      if (night.date < today || night.date > addDays(today, DEMAND_DAYS - 1)) continue;
      const occupancy = occupancyOf(type.id, night.date) ?? 0;
      if (night.free <= 0 || occupancy < HIGH_DEMAND) continue;
      for (const plan of catalog.plans.filter((candidate) => candidate.active)) {
        const rate = byKey.get(rateKey(plan.id, type.id, night.date));
        if (!rate) continue;
        changes.push({
          ratePlanId: plan.id,
          roomTypeId: type.id,
          date: night.date,
          minStay: rate.minStay,
          fromCents: rate.amountCents,
          toCents: Math.round((rate.amountCents * (1 + DEMAND_RAISE)) / 100) * 100,
        });
      }
    }
  return changes;
};

export type PriceBatch = {
  ratePlanId: string;
  roomTypeId: string;
  amountCents: number;
  runs: NightRun[];
};

/**
 * Los cambios de precio agrupados como los aplica la API: por plan, tipo e importe, en tramos
 * de noches seguidas.
 */
export const priceBatches = (
  changes: Pick<PriceChange, "ratePlanId" | "roomTypeId" | "date" | "minStay" | "toCents">[],
): PriceBatch[] => {
  const groups = new Map<string, typeof changes>();
  for (const change of changes) {
    const key = `${change.ratePlanId}|${change.roomTypeId}|${change.toCents}`;
    groups.set(key, [...(groups.get(key) ?? []), change]);
  }
  return [...groups.values()].map((group) => ({
    ratePlanId: group[0]?.ratePlanId ?? "",
    roomTypeId: group[0]?.roomTypeId ?? "",
    amountCents: group[0]?.toCents ?? 0,
    runs: nightRuns(group),
  }));
};

/** Deshacer una subida: devolver a cada noche el precio que tenía. */
export const undoBatches = (changes: PriceChange[]) =>
  priceBatches(
    changes
      .filter((change) => change.fromCents !== null)
      .map((change) => ({ ...change, toCents: change.fromCents ?? 0 })),
  );

/**
 * Lo que distingue una propuesta de otra: qué cambia, no cómo se escribe. Si mañana llega otra
 * reserva sin habitación o cambia un precio, la huella cambia y la propuesta vuelve a salir.
 */
export const proposalFingerprint = (items: readonly (Assignment | PriceChange)[]) =>
  items
    .map((item) =>
      "roomId" in item
        ? `${item.reservationId}>${item.roomId}`
        : `${item.ratePlanId}/${item.roomTypeId}/${item.date}>${item.toCents}`,
    )
    .sort()
    .join("|");
