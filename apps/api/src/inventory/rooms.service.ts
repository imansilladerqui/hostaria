import type { CreateRoomInput, Room, UpdateRoomInput } from "@hostaria/shared";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import { ChannelOutbox } from "../channels/channelOutbox.js";
import { apiError } from "../common/apiError.js";
import { type Database, DB } from "../db/client.js";
import { rooms } from "../db/schema.js";

const roomColumns = {
  id: rooms.id,
  roomTypeId: rooms.roomTypeId,
  number: rooms.number,
  floor: rooms.floor,
  active: rooms.active,
};

const notFound = () => new NotFoundException(apiError("roomNotFound", "Habitación no encontrada"));

@Injectable()
export class RoomsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly channels: ChannelOutbox,
  ) {}

  list(hotelId: string): Promise<Room[]> {
    return this.db
      .select(roomColumns)
      .from(rooms)
      .where(eq(rooms.hotelId, hotelId))
      .orderBy(asc(rooms.floor), asc(rooms.number));
  }

  /**
   * No comprobamos a mano que el tipo de habitación sea de este hotel: la clave foránea
   * compuesta (hotel_id, room_type_id) lo hace en la base, sin huecos de concurrencia.
   * Si no cuadra, el DatabaseErrorFilter responde 400.
   */
  /** Una habitación más, menos o de otro tipo cambia la disponibilidad de todo el año. */
  async create(hotelId: string, input: CreateRoomInput): Promise<Room> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(rooms)
        .values({ ...input, hotelId })
        .returning(roomColumns);
      if (!row) throw new Error("INSERT sin fila devuelta");
      await this.channels.markHorizon(tx, hotelId, row.roomTypeId);
      return row;
    });
  }

  async update(hotelId: string, id: string, input: UpdateRoomInput): Promise<Room> {
    return this.db.transaction(async (tx) => {
      const [before] = await tx
        .select(roomColumns)
        .from(rooms)
        .where(and(eq(rooms.id, id), eq(rooms.hotelId, hotelId)));
      const [row] = await tx
        .update(rooms)
        .set(input)
        .where(and(eq(rooms.id, id), eq(rooms.hotelId, hotelId)))
        .returning(roomColumns);
      if (!row || !before) throw notFound();
      if (before.active !== row.active || before.roomTypeId !== row.roomTypeId) {
        await this.channels.markHorizon(tx, hotelId, before.roomTypeId);
        if (before.roomTypeId !== row.roomTypeId) {
          await this.channels.markHorizon(tx, hotelId, row.roomTypeId);
        }
      }
      return row;
    });
  }

  async remove(hotelId: string, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const deleted = await tx
        .delete(rooms)
        .where(and(eq(rooms.id, id), eq(rooms.hotelId, hotelId)))
        .returning({ roomTypeId: rooms.roomTypeId });
      const [room] = deleted;
      if (!room) throw notFound();
      await this.channels.markHorizon(tx, hotelId, room.roomTypeId);
    });
  }
}
