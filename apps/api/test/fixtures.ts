import { addDays, eachDate, todayIn } from "@hostaria/shared";
import { and, eq, sql } from "drizzle-orm";
import { hashPassword } from "../src/auth/password.js";
import type { Database } from "../src/db/client.js";
import {
  accessRequests,
  aiActions,
  cancellationPolicies,
  dailyRates,
  guests,
  hotelInvitations,
  hotels,
  invoiceCounters,
  invoiceLines,
  invoices,
  memberships,
  platformAdmins,
  platformEvents,
  ratePlans,
  reservationGuests,
  reservationNights,
  reservations,
  rooms,
  roomTypes,
  sessions,
  users,
} from "../src/db/schema.js";

/**
 * Los datos con los que empieza cada test, en la base de Docker de los tests (nunca en la tuya):
 * dos hoteles (el segundo, para comprobar que uno no ve los datos del otro), su equipo, sus
 * habitaciones, un año de precios y unas pocas reservas fijas (abajo, `STAYS`): las que buscan
 * los tests que trabajan sobre reservas ya existentes.
 * Los correos son .test, un dominio que por norma (RFC 2606) no existe.
 */
export const TEST_PASSWORD = "hostaria-tests-2027";

const HOTELS = {
  colibri: {
    name: "sample_colibri",
    legalName: "Sample Colibri S.L.",
    taxId: "B00000001",
    address: "Calle de las Huertas 12, 28012 Madrid",
  },
  sol: {
    name: "Hostal Sol",
    legalName: "Hostal Sol C.B.",
    taxId: "E00000002",
    address: "Plaza del Sol 3, 41001 Sevilla",
  },
} as const;
type HotelKey = keyof typeof HOTELS;

const USERS = [
  { email: "direccion@samplecolibri.test", name: "Marta Ruiz", hotel: "colibri", role: "owner" },
  {
    email: "recepcion@samplecolibri.test",
    name: "Javier López",
    hotel: "colibri",
    role: "reception",
  },
  {
    email: "limpieza@samplecolibri.test",
    name: "Rosa Díaz",
    hotel: "colibri",
    role: "housekeeping",
  },
  { email: "direccion@hostalsol.test", name: "Luis Moreno", hotel: "sol", role: "owner" },
] as const;

/** Marta dirige sample_colibri y cubre la recepción del Hostal Sol: «Mis hoteles» y roles. */
const EXTRA_MEMBERSHIP = { email: "direccion@samplecolibri.test", hotel: "sol", role: "reception" };
/** Del equipo de la plataforma: entra en /plataforma. */
const PLATFORM_ADMIN = "direccion@samplecolibri.test";

const ROOM_TYPES: Record<
  HotelKey,
  { code: string; name: string; base: number; max: number; factor: number; rooms: string[] }[]
> = {
  colibri: [
    {
      code: "DBL",
      name: "Doble estándar",
      base: 2,
      max: 2,
      factor: 1,
      rooms: ["101", "102", "103", "104", "201", "202", "203", "204"],
    },
    {
      code: "DBS",
      name: "Doble superior",
      base: 2,
      max: 3,
      factor: 1.25,
      rooms: ["105", "106", "205", "206", "301", "302"],
    },
    { code: "TPL", name: "Triple", base: 3, max: 3, factor: 1.4, rooms: ["303", "304", "305"] },
    { code: "SUI", name: "Suite", base: 2, max: 4, factor: 2, rooms: ["306", "307", "308"] },
  ],
  sol: [
    { code: "DBL", name: "Doble", base: 2, max: 2, factor: 1, rooms: ["1", "2", "3", "4", "5"] },
  ],
};

const POLICIES = {
  flexible: { name: "Flexible", freeCancellationDays: 2, penalty: "first_night" },
  nonRefundable: { name: "No reembolsable", freeCancellationDays: null, penalty: "full_stay" },
} as const;

const RATE_PLANS = [
  {
    code: "FLEX",
    name: "Flexible",
    mealPlan: "room_only",
    policy: "flexible",
    factor: 1,
    extra: 0,
  },
  {
    code: "NRF",
    name: "No reembolsable",
    mealPlan: "room_only",
    policy: "nonRefundable",
    factor: 0.9,
    extra: 0,
  },
  {
    code: "FLEX_BB",
    name: "Flexible con desayuno",
    mealPlan: "breakfast",
    policy: "flexible",
    factor: 1,
    extra: 1200,
  },
] as const;

/** 100 € la doble estándar; el resto, en proporción. Un año desde hoy. */
const BASE_PRICE_CENTS = 10_000;
const RATE_DAYS = 365;

const addHotel = async (tx: Database, key: HotelKey) => {
  const [hotel] = await tx
    .insert(hotels)
    .values({ ...HOTELS[key], onboardedAt: new Date() })
    .returning({ id: hotels.id });
  if (!hotel) throw new Error(`No se pudo crear ${key}`);
  const hotelId = hotel.id;

  const policyIds = {} as Record<keyof typeof POLICIES, string>;
  for (const [policyKey, policy] of Object.entries(POLICIES) as [
    keyof typeof POLICIES,
    (typeof POLICIES)[keyof typeof POLICIES],
  ][]) {
    const [row] = await tx
      .insert(cancellationPolicies)
      .values({ hotelId, ...policy })
      .returning({ id: cancellationPolicies.id });
    if (row) policyIds[policyKey] = row.id;
  }
  const plans = await tx
    .insert(ratePlans)
    .values(
      RATE_PLANS.map((plan) => ({
        hotelId,
        code: plan.code,
        name: plan.name,
        mealPlan: plan.mealPlan,
        cancellationPolicyId: policyIds[plan.policy],
      })),
    )
    .returning({ id: ratePlans.id, code: ratePlans.code });

  const today = todayIn("Europe/Madrid");
  const dates = eachDate(today, addDays(today, RATE_DAYS - 1));
  for (const [index, type] of ROOM_TYPES[key].entries()) {
    const [row] = await tx
      .insert(roomTypes)
      .values({
        hotelId,
        code: type.code,
        name: type.name,
        baseOccupancy: type.base,
        maxOccupancy: type.max,
        sortOrder: index + 1,
      })
      .returning({ id: roomTypes.id });
    if (!row) throw new Error(`No se pudo crear el tipo ${type.code}`);
    await tx.insert(rooms).values(
      type.rooms.map((number) => ({
        hotelId,
        roomTypeId: row.id,
        number,
        floor: number.length === 3 ? Number(number[0]) : 0,
      })),
    );
    for (const plan of plans) {
      const settings = RATE_PLANS.find((item) => item.code === plan.code);
      if (!settings) continue;
      const amountCents =
        Math.round((BASE_PRICE_CENTS * type.factor * settings.factor) / 100) * 100 +
        settings.extra * type.base;
      const rows = dates.map((date) => ({
        hotelId,
        ratePlanId: plan.id,
        roomTypeId: row.id,
        date,
        amountCents,
        minStay: 1,
      }));
      for (let start = 0; start < rows.length; start += 1000) {
        await tx.insert(dailyRates).values(rows.slice(start, start + 1000));
      }
    }
  }
  return hotelId;
};

/**
 * Las reservas de partida. En sample_colibri: una estancia en curso con su huésped, 22 futuras
 * baratas (por debajo del límite de la factura simplificada, la mitad en no reembolsable), una
 * cara y una sin habitación para esta semana. En el Hostal Sol, una estancia en curso con su
 * huésped: para ver que un hotel no ve los datos del otro.
 */
type Stay = {
  type: string;
  plan: string;
  room: string | null;
  from: number;
  nights: number;
  status: "confirmed" | "checked_in";
  guest: string;
};
const STAYS: Record<HotelKey, Stay[]> = {
  colibri: [
    {
      type: "DBL",
      plan: "FLEX",
      room: "101",
      from: -2,
      nights: 5,
      status: "checked_in",
      guest: "Laura Gómez",
    },
    {
      type: "DBS",
      plan: "FLEX",
      room: null,
      from: 4,
      nights: 2,
      status: "confirmed",
      guest: "Pablo Navarro",
    },
    {
      type: "SUI",
      plan: "FLEX",
      room: "306",
      from: 30,
      nights: 3,
      status: "confirmed",
      guest: "Claire Dubois",
    },
    ...Array.from(
      { length: 22 },
      (_, index): Stay => ({
        type: "DBL",
        plan: index % 2 ? "NRF" : "FLEX",
        room: null,
        from: 3 + index * 4,
        nights: 2,
        status: "confirmed",
        guest: `Huésped ${index + 1}`,
      }),
    ),
  ],
  sol: [
    {
      type: "DBL",
      plan: "FLEX",
      room: "1",
      from: -1,
      nights: 3,
      status: "checked_in",
      guest: "Hugo Sanz",
    },
  ],
};

const addStays = async (tx: Database, hotelId: string, key: HotelKey) => {
  const today = todayIn("Europe/Madrid");
  for (const [index, stay] of STAYS[key].entries()) {
    const [type] = await tx
      .select({ id: roomTypes.id })
      .from(roomTypes)
      .where(and(eq(roomTypes.hotelId, hotelId), eq(roomTypes.code, stay.type)));
    const [plan] = await tx
      .select({ id: ratePlans.id, policy: ratePlans.cancellationPolicyId })
      .from(ratePlans)
      .where(and(eq(ratePlans.hotelId, hotelId), eq(ratePlans.code, stay.plan)));
    const [policy] = await tx
      .select()
      .from(cancellationPolicies)
      .where(eq(cancellationPolicies.id, plan?.policy ?? ""));
    const [room] = stay.room
      ? await tx
          .select({ id: rooms.id })
          .from(rooms)
          .where(and(eq(rooms.hotelId, hotelId), eq(rooms.number, stay.room)))
      : [];
    if (!type || !plan || !policy) throw new Error(`Falta ${stay.type}/${stay.plan}`);
    const checkIn = addDays(today, stay.from);
    const checkOut = addDays(today, stay.from + stay.nights);
    const nightly = await tx
      .select({ date: dailyRates.date, amountCents: dailyRates.amountCents })
      .from(dailyRates)
      .where(
        and(
          eq(dailyRates.ratePlanId, plan.id),
          eq(dailyRates.roomTypeId, type.id),
          sql`${dailyRates.date} >= ${checkIn} and ${dailyRates.date} < ${checkOut}`,
        ),
      );
    // Las noches ya pasadas no tienen precio en la tabla (empieza hoy): al de hoy.
    const price = nightly[0]?.amountCents ?? 10_000;
    const nights = eachDate(checkIn, addDays(checkOut, -1)).map((date) => ({
      date,
      amountCents: nightly.find((night) => night.date === date)?.amountCents ?? price,
    }));
    const [reservation] = await tx
      .insert(reservations)
      .values({
        hotelId,
        code: index + 1,
        status: stay.status,
        source: "direct",
        roomTypeId: type.id,
        roomId: room?.id ?? null,
        ratePlanId: plan.id,
        checkIn,
        checkOut,
        adults: 2,
        children: 0,
        guestName: stay.guest,
        guestEmail: `huesped${index + 1}@correo.test`,
        totalCents: nights.reduce((sum, night) => sum + night.amountCents, 0),
        cancellationFreeDays: policy.freeCancellationDays,
        cancellationPenalty: policy.penalty,
      })
      .returning({ id: reservations.id });
    if (!reservation) throw new Error("No se pudo crear la reserva");
    await tx
      .insert(reservationNights)
      .values(nights.map((night) => ({ reservationId: reservation.id, ...night })));
    if (stay.status === "checked_in") {
      const [firstName = "", lastName1 = ""] = stay.guest.split(" ");
      const [guest] = await tx
        .insert(guests)
        .values({
          hotelId,
          firstName,
          lastName1,
          birthDate: "1985-04-12",
          sex: "female",
          nationality: "ESP",
          documentType: "dni",
          documentNumber: key === "colibri" ? "00000000T" : "00000001R",
          address: "Calle Mayor 10",
          city: "Madrid",
          postalCode: "28013",
          country: "ESP",
        })
        .returning({ id: guests.id });
      if (guest) {
        await tx
          .insert(reservationGuests)
          .values({ hotelId, reservationId: reservation.id, guestId: guest.id, position: 0 });
      }
    }
  }
  await tx.update(hotels).set({ reservationSeq: STAYS[key].length }).where(eq(hotels.id, hotelId));
};

/** Deja la base de los tests como al principio: todo borrado y los datos de arriba. */
export const resetDatabase = async (db: Database) => {
  const passwordHash = await hashPassword(TEST_PASSWORD);
  await db.transaction(async (tx) => {
    // Lo que no va en cascada al borrar un hotel (datos personales, dinero, facturas).
    for (const table of [
      sessions,
      reservationGuests,
      guests,
      invoiceLines,
      invoices,
      invoiceCounters,
      aiActions,
      platformEvents,
      accessRequests,
      hotelInvitations,
      hotels,
      users,
    ]) {
      await tx.delete(table);
    }
    const hotelIds = {} as Record<HotelKey, string>;
    for (const key of Object.keys(HOTELS) as HotelKey[]) {
      hotelIds[key] = await addHotel(tx as unknown as Database, key);
      await addStays(tx as unknown as Database, hotelIds[key], key);
    }
    const userIds: Record<string, string> = {};
    for (const user of USERS) {
      const [firstName = user.name, ...rest] = user.name.split(" ");
      const [row] = await tx
        .insert(users)
        .values({
          email: user.email,
          name: user.name,
          firstName,
          lastName: rest.join(" "),
          passwordHash,
        })
        .returning({ id: users.id });
      if (!row) throw new Error(`No se pudo crear ${user.email}`);
      userIds[user.email] = row.id;
      await tx
        .insert(memberships)
        .values({ userId: row.id, hotelId: hotelIds[user.hotel], role: user.role });
    }
    await tx.insert(memberships).values({
      userId: userIds[EXTRA_MEMBERSHIP.email] ?? "",
      hotelId: hotelIds[EXTRA_MEMBERSHIP.hotel as HotelKey],
      role: EXTRA_MEMBERSHIP.role as "reception",
      // Un segundo después: el primer hotel de cada persona sigue siendo el suyo.
      createdAt: sql`now() + interval '1 second'`,
    });
    await tx.insert(platformAdmins).values({ userId: userIds[PLATFORM_ADMIN] ?? "" });
  });
};
