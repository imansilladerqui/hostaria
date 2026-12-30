import type { IsoDate } from "@hostaria/shared";

export const CHANNEL_CLIENT = Symbol("CHANNEL_CLIENT");

/** Fallo que no se arregla reintentando: la clave no vale, falta o los datos no se aceptan. */
export class ChannelRejectedError extends Error {}

export type ChannelProperty = { title: string; currency: string; timezone: string };
export type ChannelRoomType = { title: string; rooms: number; occupancy: number };

/** Un tramo de noches [from, to] (las dos incluidas) con el mismo valor. */
export type AvailabilityRange = {
  roomTypeId: string;
  from: IsoDate;
  to: IsoDate;
  available: number;
};
export type RateRange = {
  ratePlanId: string;
  from: IsoDate;
  to: IsoDate;
  amountCents: number;
  minStay: number;
};

/** Una revisión de reserva tal como la da el canal, con SUS ids de habitación y tarifa. */
export type ChannelRevision = {
  id: string;
  otaName: string;
  otaReservationId: string;
  status: "new" | "modified" | "cancelled";
  receivedAt: string;
  currency: string;
  guestName: string;
  guestEmail: string | null;
  rooms: {
    roomTypeId: string | null;
    ratePlanId: string | null;
    checkIn: IsoDate;
    checkOut: IsoDate;
    adults: number;
    children: number;
    amountCents: number;
  }[];
};

/**
 * Channex visto desde hostar.ia. Todos los ids de este contrato son los de Channex: la
 * correspondencia con los nuestros la lleva quien llama.
 */
export interface ChannelClient {
  createProperty(property: ChannelProperty): Promise<string>;
  createRoomType(propertyId: string, roomType: ChannelRoomType): Promise<string>;
  updateRoomType(propertyId: string, id: string, roomType: ChannelRoomType): Promise<void>;
  createRatePlan(
    propertyId: string,
    roomTypeId: string,
    plan: { title: string; currency: string; occupancy: number },
  ): Promise<string>;
  /** Repetirlo con los mismos datos no cambia nada. */
  pushAri(propertyId: string, availability: AvailabilityRange[], rates: RateRange[]): Promise<void>;
  /** Las revisiones que aún no se han confirmado, de la más antigua a la más nueva. */
  pendingRevisions(propertyId: string): Promise<ChannelRevision[]>;
  /** Confirma que una revisión ya está guardada aquí: no vuelve a llegar. */
  acknowledge(revisionId: string): Promise<void>;
}

/** Sin clave de Channex: cada intento falla con un motivo claro, sin fingir nada. */
export class MissingChannelClient implements ChannelClient {
  private fail(): never {
    throw new ChannelRejectedError("Falta la clave de Channex (CHANNEX_API_KEY)");
  }
  async createProperty(): Promise<string> {
    return this.fail();
  }
  async createRoomType(): Promise<string> {
    return this.fail();
  }
  async updateRoomType(): Promise<void> {
    this.fail();
  }
  async createRatePlan(): Promise<string> {
    return this.fail();
  }
  async pushAri(): Promise<void> {
    this.fail();
  }
  async pendingRevisions(): Promise<ChannelRevision[]> {
    return this.fail();
  }
  async acknowledge(): Promise<void> {
    this.fail();
  }
}
