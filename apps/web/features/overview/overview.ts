import type { DailyRate, IsoDate, Planning, RatePlan, Room } from "@hostaria/shared";
import { type BuildingDay, buildDays, dayStats } from "@/features/planning/building";

/**
 * El estado del hotel en cuatro cifras por dominio, con funciones puras: datos de la API →
 * resumen. Sin React ni DOM, así que se prueba en milisegundos y la vista solo pinta.
 */

type TodaySummary = {
  totalRooms: number;
  occupied: number;
  /** 0–1. */
  occupancy: number;
  arrivals: number;
  departures: number;
  /** Llegan hoy y todavía no tienen habitación: lo primero que hay que resolver. */
  arrivalsWithoutRoom: number;
};

type AheadSummary = {
  nights: BuildingDay[];
  averageOccupancy: number;
  peak: BuildingDay | null;
  /** Reservas que llegan en el periodo. */
  reservations: number;
  revenueCents: number;
  withoutRoom: number;
};

type RatesSummary = {
  activePlans: number;
  /** Noches sin precio entre todas las combinaciones plan activo × tipo con habitaciones. */
  missingNights: number;
  firstMissing: IsoDate | null;
  /** Las combinaciones con más huecos, de peor a mejor. */
  gaps: { planCode: string; typeCode: string; nights: number }[];
};

type InventorySummary = {
  rooms: number;
  inactiveRooms: number;
  types: number;
  floors: number;
  roomsWithoutFloor: number;
};

const live = (planning: Planning) =>
  planning.reservations.filter((reservation) => reservation.status !== "cancelled");

export const summarizeToday = (planning: Planning, today: IsoDate): TodaySummary => {
  const [night] = buildDays(planning, [today]);
  const totalRooms = planning.roomTypes.reduce((total, type) => total + type.rooms.length, 0);
  const stats = dayStats(planning, today);
  return {
    totalRooms,
    occupied: totalRooms - (night?.free ?? totalRooms),
    occupancy: night?.occupancy ?? 0,
    arrivals: stats.arrivals,
    departures: stats.departures,
    arrivalsWithoutRoom: live(planning).filter(
      (reservation) => reservation.checkIn === today && reservation.roomId === null,
    ).length,
  };
};

export const summarizeAhead = (planning: Planning, days: IsoDate[]): AheadSummary => {
  const nights = buildDays(planning, days);
  const first = days[0];
  const last = days[days.length - 1];
  const arriving = live(planning).filter(
    (reservation) =>
      first !== undefined &&
      last !== undefined &&
      reservation.checkIn >= first &&
      reservation.checkIn <= last,
  );
  const peak = nights.reduce<BuildingDay | null>(
    (best, night) => (best === null || night.occupancy > best.occupancy ? night : best),
    null,
  );
  return {
    nights,
    averageOccupancy:
      nights.length === 0
        ? 0
        : nights.reduce((total, night) => total + night.occupancy, 0) / nights.length,
    peak,
    reservations: arriving.length,
    revenueCents: arriving.reduce((total, reservation) => total + reservation.totalCents, 0),
    // Desde hoy en adelante, aunque lleguen después del periodo: todas hay que asignarlas.
    withoutRoom: live(planning).filter(
      (reservation) =>
        first !== undefined && reservation.checkIn >= first && reservation.roomId === null,
    ).length,
  };
};

export const summarizeRates = ({
  planning,
  plans,
  rates,
  days,
}: {
  planning: Planning;
  plans: RatePlan[];
  rates: DailyRate[];
  days: IsoDate[];
}): RatesSummary => {
  const priced = new Set(rates.map((rate) => `${rate.ratePlanId}|${rate.roomTypeId}|${rate.date}`));
  const sellable = planning.roomTypes.filter((type) => type.rooms.length > 0);
  const active = plans.filter((plan) => plan.active);
  const gaps: RatesSummary["gaps"] = [];
  let firstMissing: IsoDate | null = null;

  for (const plan of active) {
    for (const type of sellable) {
      const missing = days.filter((date) => !priced.has(`${plan.id}|${type.id}|${date}`));
      if (missing.length === 0) continue;
      gaps.push({ planCode: plan.code, typeCode: type.code, nights: missing.length });
      const [earliest] = missing;
      if (earliest && (firstMissing === null || earliest < firstMissing)) firstMissing = earliest;
    }
  }

  gaps.sort((a, b) => b.nights - a.nights || a.planCode.localeCompare(b.planCode));
  return {
    activePlans: active.length,
    missingNights: gaps.reduce((total, gap) => total + gap.nights, 0),
    firstMissing,
    gaps,
  };
};

export const summarizeInventory = (planning: Planning, rooms: Room[]): InventorySummary => {
  const active = rooms.filter((room) => room.active);
  return {
    rooms: active.length,
    inactiveRooms: rooms.length - active.length,
    types: planning.roomTypes.length,
    floors: new Set(active.flatMap((room) => (room.floor === null ? [] : [room.floor]))).size,
    roomsWithoutFloor: active.filter((room) => room.floor === null).length,
  };
};
