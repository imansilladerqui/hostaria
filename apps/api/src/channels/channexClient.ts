import { z } from "zod";
import {
  type AvailabilityRange,
  type ChannelClient,
  type ChannelProperty,
  ChannelRejectedError,
  type ChannelRevision,
  type ChannelRoomType,
  MissingChannelClient,
  type RateRange,
} from "./channelClient.js";

/** Lo que tarda como mucho una llamada: después se reintenta. */
const TIMEOUT_MS = 15_000;

const createdSchema = z.object({ data: z.object({ id: z.string().min(1) }) });

const money = z.union([z.string(), z.number()]).transform((value) => Math.round(+value * 100));
const revisionSchema = z.object({
  id: z.string(),
  attributes: z.object({
    ota_name: z.string(),
    ota_reservation_code: z.string(),
    status: z.enum(["new", "modified", "cancelled"]),
    inserted_at: z.string(),
    currency: z.string(),
    customer: z
      .object({
        name: z.string().nullish(),
        surname: z.string().nullish(),
        mail: z.string().nullish(),
      })
      .nullish(),
    rooms: z.array(
      z.object({
        room_type_id: z.string().nullish(),
        rate_plan_id: z.string().nullish(),
        checkin_date: z.iso.date(),
        checkout_date: z.iso.date(),
        occupancy: z.object({ adults: z.number(), children: z.number().default(0) }),
        amount: money,
      }),
    ),
  }),
});

/** La API de Channex (https://docs.channex.io), con la clave única de hostar.ia. */
export class ChannexClient implements ChannelClient {
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  private async call(method: string, path: string, body?: unknown): Promise<unknown> {
    const response = await this.request(`${this.baseUrl}${path}`, {
      method,
      headers: { "user-api-key": this.apiKey, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data: unknown = await response.json().catch(() => null);
    if (response.ok) return data;
    // Solo el código y el detalle del error: nunca la clave ni lo que enviamos.
    const detail = JSON.stringify((data as { errors?: unknown } | null)?.errors ?? "");
    const message = `Channex respondió ${response.status} ${detail}`.slice(0, 300);
    // 429 y 5xx pasan solos; el resto de 4xx no se arregla reintentando.
    if (response.status === 429 || response.status >= 500) throw new Error(message);
    throw new ChannelRejectedError(message);
  }

  private async create(path: string, body: unknown) {
    return createdSchema.parse(await this.call("POST", path, body)).data.id;
  }

  createProperty({ title, currency, timezone }: ChannelProperty) {
    return this.create("/properties", { property: { title, currency, timezone } });
  }

  private roomTypeBody(propertyId: string, { title, rooms, occupancy }: ChannelRoomType) {
    return {
      room_type: {
        property_id: propertyId,
        title,
        // Channex pide al menos una; las libres que se envían siguen siendo las reales.
        count_of_rooms: Math.max(rooms, 1),
        occ_adults: occupancy,
        occ_children: 0,
        occ_infants: 0,
        default_occupancy: occupancy,
      },
    };
  }

  createRoomType(propertyId: string, roomType: ChannelRoomType) {
    return this.create("/room_types", this.roomTypeBody(propertyId, roomType));
  }

  async updateRoomType(propertyId: string, id: string, roomType: ChannelRoomType) {
    await this.call("PUT", `/room_types/${id}`, this.roomTypeBody(propertyId, roomType));
  }

  createRatePlan(
    propertyId: string,
    roomTypeId: string,
    plan: { title: string; currency: string; occupancy: number },
  ) {
    return this.create("/rate_plans", {
      rate_plan: {
        property_id: propertyId,
        room_type_id: roomTypeId,
        title: plan.title,
        currency: plan.currency,
        options: [{ occupancy: plan.occupancy, is_primary: true }],
      },
    });
  }

  async pushAri(propertyId: string, availability: AvailabilityRange[], rates: RateRange[]) {
    // Una llamada de cada: Channex limita a 10 por minuto y propiedad.
    if (availability.length) {
      await this.call("POST", "/availability", {
        values: availability.map((range) => ({
          property_id: propertyId,
          room_type_id: range.roomTypeId,
          date_from: range.from,
          date_to: range.to,
          availability: range.available,
        })),
      });
    }
    if (rates.length) {
      await this.call("POST", "/restrictions", {
        values: rates.map((range) => ({
          property_id: propertyId,
          rate_plan_id: range.ratePlanId,
          date_from: range.from,
          date_to: range.to,
          rate: (range.amountCents / 100).toFixed(2),
          min_stay_arrival: range.minStay,
        })),
      });
    }
  }

  async pendingRevisions(propertyId: string): Promise<ChannelRevision[]> {
    const response = await this.call(
      "GET",
      `/booking_revisions/feed?filter[property_id]=${encodeURIComponent(propertyId)}&order[inserted_at]=asc`,
    );
    const { data } = z.object({ data: z.array(revisionSchema) }).parse(response);
    return data.map(({ id, attributes }) => ({
      id,
      otaName: attributes.ota_name,
      otaReservationId: attributes.ota_reservation_code,
      status: attributes.status,
      receivedAt: attributes.inserted_at,
      currency: attributes.currency,
      guestName:
        [attributes.customer?.name, attributes.customer?.surname].filter(Boolean).join(" ") ||
        "Sin nombre",
      guestEmail: attributes.customer?.mail || null,
      rooms: attributes.rooms.map((room) => ({
        roomTypeId: room.room_type_id ?? null,
        ratePlanId: room.rate_plan_id ?? null,
        checkIn: room.checkin_date,
        checkOut: room.checkout_date,
        adults: room.occupancy.adults,
        children: room.occupancy.children,
        amountCents: room.amount,
      })),
    }));
  }

  async acknowledge(revisionId: string) {
    await this.call("POST", `/booking_revisions/${encodeURIComponent(revisionId)}/ack`, {});
  }
}

export const channelClientFrom = (env: {
  CHANNEX_API_KEY?: string | undefined;
  CHANNEX_API_URL: string;
}): ChannelClient =>
  env.CHANNEX_API_KEY
    ? new ChannexClient(env.CHANNEX_API_KEY, env.CHANNEX_API_URL)
    : new MissingChannelClient();
