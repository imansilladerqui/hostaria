import {
  addDays,
  type ImportRoomTypesInput,
  ONBOARDING_STEPS,
  type Onboarding,
  type OnboardingStep,
  todayIn,
} from "@hostaria/shared";
import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { and, asc, count, eq, gte, isNull, sql } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { type Database, DB } from "../db/client.js";
import {
  dailyRates,
  guests,
  hotels,
  ratePlans,
  reservations,
  rooms,
  roomTypes,
} from "../db/schema.js";
import { RoomsService } from "../inventory/rooms.service.js";
import { RoomTypesService } from "../inventory/roomTypes.service.js";
import { CancellationPoliciesService } from "../rates/cancellationPolicies.service.js";
import { DailyRatesService } from "../rates/dailyRates.service.js";
import { RatePlansService } from "../rates/ratePlans.service.js";

/** Sin acentos ni mayúsculas: «Dóble» y «doble» son el mismo tipo. */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/**
 * Un código corto y único a partir del nombre: «Doble superior» → DOB; si ya existe, DOB2,
 * DOB3… Así el hotel no tiene que inventarse códigos para lo que la IA leyó en su Excel.
 */
const uniqueCode = (name: string, taken: Set<string>) => {
  const letters = fold(name)
    .replace(/[^a-z0-9]/g, "")
    .toUpperCase();
  const base = (letters.slice(0, 3) || "HAB").padEnd(2, "X");
  if (!taken.has(base)) return base;
  for (let suffix = 2; ; suffix++) {
    if (!taken.has(`${base}${suffix}`)) return `${base}${suffix}`;
  }
};

/** El precio rápido cubre un año: el máximo de un cambio masivo de precios (366 días). */
const QUICK_PRICE_DAYS = 365;

/**
 * El asistente de Bienvenida. No guarda en qué paso va nadie: cada paso está hecho o no según
 * los datos que ya hay (habitaciones, precios, reservas). Así no se desincroniza nunca, y un
 * hotel que configure algo desde Ajustes ve el paso marcado igual.
 * Corre dentro de la transacción del hotel (RLS), con los mismos servicios que el panel.
 */
@Injectable()
export class OnboardingService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly roomTypesService: RoomTypesService,
    private readonly roomsService: RoomsService,
    private readonly policies: CancellationPoliciesService,
    private readonly plans: RatePlansService,
    private readonly rates: DailyRatesService,
  ) {}

  async status(hotelId: string): Promise<Onboarding> {
    const [hotel] = await this.db
      .select({
        timezone: hotels.timezone,
        address: hotels.address,
        onboardedAt: hotels.onboardedAt,
      })
      .from(hotels)
      .where(eq(hotels.id, hotelId));
    if (!hotel) throw new Error("Hotel no encontrado");
    const today = todayIn(hotel.timezone);

    // Independientes entre sí: en paralelo. Dentro de la transacción del hotel van en fila
    // por la misma conexión, pero el código se lee igual y no se espera a cada una a mano.
    const [types, roomRows, priced, [booked], [people], [unassigned]] = await Promise.all([
      this.db
        .select({ id: roomTypes.id, code: roomTypes.code, name: roomTypes.name })
        .from(roomTypes)
        .where(eq(roomTypes.active, true))
        .orderBy(asc(roomTypes.sortOrder), asc(roomTypes.code)),
      this.db
        .select({ roomTypeId: rooms.roomTypeId, number: rooms.number })
        .from(rooms)
        .orderBy(asc(rooms.number)),
      this.db
        .selectDistinct({ roomTypeId: dailyRates.roomTypeId })
        .from(dailyRates)
        .where(gte(dailyRates.date, today)),
      this.db.select({ value: count() }).from(reservations),
      this.db.select({ value: count() }).from(guests),
      // Las que aún se van a alojar y no tienen habitación: lo primero que hay que mirar.
      this.db
        .select({ value: count() })
        .from(reservations)
        .where(
          and(
            eq(reservations.status, "confirmed"),
            gte(reservations.checkOut, today),
            isNull(reservations.roomId),
          ),
        ),
    ]);
    const pricedIds = new Set(priced.map((row) => row.roomTypeId));
    const roomTypesList = types.map((type) => ({
      ...type,
      rooms: roomRows.filter((room) => room.roomTypeId === type.id).map((room) => room.number),
      priced: pricedIds.has(type.id),
    }));
    const done: Record<OnboardingStep, boolean> = {
      // El usuario se crea al abrir el enlace: si estás aquí, ya está hecho.
      account: true,
      // Los datos fiscales que salen en las facturas. Se piden en el alta.
      hotel: hotel.address.length > 0,
      // Sus reservas actuales, o, si es un hotel nuevo sin reservas, sus habitaciones con precio
      // (las dio a mano con «No tengo reservas todavía»). En los dos casos ya puede vender.
      import:
        (booked?.value ?? 0) > 0 ||
        (roomRows.length > 0 && roomTypesList.every((type) => type.priced)),
    };
    return {
      completedAt: hotel.onboardedAt?.toISOString() ?? null,
      steps: ONBOARDING_STEPS.map((key) => ({
        key,
        done: done[key],
      })),
      counts: {
        roomTypes: types.length,
        rooms: roomRows.length,
        pricedTypes: roomTypesList.filter((type) => type.priced).length,
        reservations: booked?.value ?? 0,
        guests: people?.value ?? 0,
        withoutRoom: unassigned?.value ?? 0,
        unpricedTypes: roomTypesList.filter((type) => !type.priced).length,
      },
      roomTypes: roomTypesList,
    };
  }

  /**
   * Crea los tipos que la IA encontró en el Excel y aún no existen, con lo único que el Excel
   * no trae: cuántas habitaciones hay de cada uno y su precio por noche. Todo en la transacción
   * de la petición: o se crean todos, o ninguno.
   * - El código sale del nombre («Doble superior» → DOB), sin repetir los que ya hay.
   * - Las habitaciones llevan los números del Excel (los que no estén cogidos); si hacen falta
   *   más, siguen a los que ya existen: 101, 102… Se cambian después en Ajustes.
   * - El precio vale para los próximos 12 meses. Si no hay tarifa, se crea la estándar.
   */
  async roomTypesFromImport(hotelId: string, input: ImportRoomTypesInput): Promise<Onboarding> {
    const [existingTypes, existingRooms, [hotel]] = await Promise.all([
      this.db.select({ code: roomTypes.code, name: roomTypes.name }).from(roomTypes),
      this.db.select({ number: rooms.number }).from(rooms),
      this.db.select({ timezone: hotels.timezone }).from(hotels).where(eq(hotels.id, hotelId)),
    ]);
    const known = new Set(existingTypes.map((type) => fold(type.name)));
    const fresh = input.types.filter((type) => !known.has(fold(type.name)));
    if (!fresh.length) return this.status(hotelId);

    const codes = new Set(existingTypes.map((type) => type.code));
    const numbers = new Set(existingRooms.map((room) => room.number));
    let next = Math.max(100, ...[...numbers].map(Number).filter(Number.isInteger)) + 1;
    const planId = await this.defaultPlan(hotelId);
    const from = todayIn(hotel?.timezone ?? "Europe/Madrid");

    for (const [index, item] of fresh.entries()) {
      const code = uniqueCode(item.name, codes);
      codes.add(code);
      const type = await this.roomTypesService.create(hotelId, {
        code,
        name: item.name,
        description: "",
        baseOccupancy: Math.min(2, item.maxOccupancy),
        maxOccupancy: item.maxOccupancy,
        sortOrder: existingTypes.length + index,
        active: true,
      });
      let made = 0;
      for (const number of item.numbers ?? []) {
        if (made >= item.rooms || numbers.has(number)) continue;
        numbers.add(number);
        await this.roomsService.create(hotelId, {
          roomTypeId: type.id,
          number,
          floor: null,
          active: true,
        });
        made++;
      }
      // Las que falten, detrás de la más alta (también de las que acaban de llegar del Excel).
      next = Math.max(
        next,
        ...[...numbers]
          .map(Number)
          .filter(Number.isInteger)
          .map((n) => n + 1),
      );
      for (; made < item.rooms; next++) {
        if (numbers.has(String(next))) continue;
        numbers.add(String(next));
        await this.roomsService.create(hotelId, {
          roomTypeId: type.id,
          number: String(next),
          floor: null,
          active: true,
        });
        made++;
      }
      await this.rates.bulkSet(hotelId, {
        ratePlanId: planId,
        roomTypeIds: [type.id],
        from,
        to: addDays(from, QUICK_PRICE_DAYS - 1),
        weekdays: [],
        amountCents: item.priceCents,
        minStay: 1,
      });
    }
    return this.status(hotelId);
  }

  /** Termina el asistente. Solo con lo imprescindible hecho: sin precios no se vende. */
  async complete(hotelId: string): Promise<Onboarding> {
    const status = await this.status(hotelId);
    const missing = status.steps.filter((step) => !step.done).map((step) => step.key);
    if (missing.length) {
      throw new ConflictException(
        apiError("onboardingIncomplete", "Faltan pasos imprescindibles", { steps: missing }),
      );
    }
    await this.db
      .update(hotels)
      .set({ onboardedAt: sql`coalesce(${hotels.onboardedAt}, now())` })
      .where(eq(hotels.id, hotelId));
    return this.status(hotelId);
  }

  private async defaultPlan(hotelId: string) {
    const [plan] = await this.db
      .select({ id: ratePlans.id })
      .from(ratePlans)
      .where(eq(ratePlans.active, true))
      .orderBy(asc(ratePlans.createdAt))
      .limit(1);
    if (plan) return plan.id;
    const policy = await this.policies.create(hotelId, {
      name: "Flexible",
      freeCancellationDays: 2,
      penalty: "first_night",
    });
    const created = await this.plans.create(hotelId, {
      code: "STD",
      name: "Tarifa estándar",
      mealPlan: "room_only",
      cancellationPolicyId: policy.id,
      active: true,
    });
    return created.id;
  }
}
