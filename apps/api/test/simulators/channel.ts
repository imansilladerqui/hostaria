import { randomUUID } from "node:crypto";
import {
  type AvailabilityRange,
  type ChannelClient,
  type ChannelProperty,
  ChannelRejectedError,
  type ChannelRevision,
  type ChannelRoomType,
  type RateRange,
} from "../../src/channels/channelClient.js";

/**
 * Solo para los tests: un Channex en memoria. La propiedad «rechazar» no admite nada, y
 * `sell` deja una reserva en la cola de la propiedad, como al vender un portal.
 */
export class SimulatedChannelClient implements ChannelClient {
  readonly roomTypes = new Map<string, ChannelRoomType>();
  readonly availability: AvailabilityRange[] = [];
  readonly rates: RateRange[] = [];
  private readonly feed: (ChannelRevision & { propertyId: string })[] = [];

  async createProperty(_property: ChannelProperty) {
    return randomUUID();
  }

  async createRoomType(propertyId: string, roomType: ChannelRoomType) {
    if (propertyId === "rechazar") throw new ChannelRejectedError("Propiedad no válida");
    const id = randomUUID();
    this.roomTypes.set(id, roomType);
    return id;
  }

  async updateRoomType(_propertyId: string, id: string, roomType: ChannelRoomType) {
    this.roomTypes.set(id, roomType);
  }

  async createRatePlan() {
    return randomUUID();
  }

  async pushAri(_propertyId: string, availability: AvailabilityRange[], rates: RateRange[]) {
    this.availability.push(...availability);
    this.rates.push(...rates);
  }

  async pendingRevisions(propertyId: string) {
    return this.feed.filter((revision) => revision.propertyId === propertyId);
  }

  async acknowledge(revisionId: string) {
    const at = this.feed.findIndex((revision) => revision.id === revisionId);
    if (at >= 0) this.feed.splice(at, 1);
  }

  /** Deja la cola vacía entre un test y otro. */
  clear() {
    this.feed.length = 0;
  }

  sell(propertyId: string, revision: ChannelRevision) {
    this.feed.push({ ...revision, propertyId });
  }
}
