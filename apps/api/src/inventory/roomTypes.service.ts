import type { CreateRoomTypeInput, RoomType, UpdateRoomTypeInput } from "@hostaria/shared";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { type Database, DB } from "../db/client.js";
import { roomTypes } from "../db/schema.js";

const roomTypeColumns = {
  id: roomTypes.id,
  code: roomTypes.code,
  name: roomTypes.name,
  description: roomTypes.description,
  baseOccupancy: roomTypes.baseOccupancy,
  maxOccupancy: roomTypes.maxOccupancy,
  sortOrder: roomTypes.sortOrder,
  active: roomTypes.active,
};

const notFound = () =>
  new NotFoundException(apiError("roomTypeNotFound", "Tipo de habitación no encontrado"));

@Injectable()
export class RoomTypesService {
  constructor(@Inject(DB) private readonly db: Database) {}

  list(hotelId: string): Promise<RoomType[]> {
    return this.db
      .select(roomTypeColumns)
      .from(roomTypes)
      .where(eq(roomTypes.hotelId, hotelId))
      .orderBy(asc(roomTypes.sortOrder), asc(roomTypes.code));
  }

  async create(hotelId: string, input: CreateRoomTypeInput): Promise<RoomType> {
    const [row] = await this.db
      .insert(roomTypes)
      .values({ ...input, hotelId })
      .returning(roomTypeColumns);
    if (!row) throw new Error("INSERT sin fila devuelta");
    return row;
  }

  /**
   * El WHERE lleva id Y hotel_id. Si el id es de otro hotel, no hay fila: 404.
   * Respondemos 404 y no 403 para no confirmar que ese id existe en otro sitio.
   */
  async update(hotelId: string, id: string, input: UpdateRoomTypeInput): Promise<RoomType> {
    const [row] = await this.db
      .update(roomTypes)
      .set(input)
      .where(and(eq(roomTypes.id, id), eq(roomTypes.hotelId, hotelId)))
      .returning(roomTypeColumns);
    if (!row) throw notFound();
    return row;
  }

  async remove(hotelId: string, id: string): Promise<void> {
    const deleted = await this.db
      .delete(roomTypes)
      .where(and(eq(roomTypes.id, id), eq(roomTypes.hotelId, hotelId)))
      .returning({ id: roomTypes.id });
    if (deleted.length === 0) throw notFound();
  }
}
