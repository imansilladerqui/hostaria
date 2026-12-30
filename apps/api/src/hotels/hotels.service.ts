import type { Hotel, UpdateHotelInput } from "@hostaria/shared";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { type Database, DB } from "../db/client.js";
import { hotels } from "../db/schema.js";

const hotelColumns = {
  id: hotels.id,
  name: hotels.name,
  legalName: hotels.legalName,
  taxId: hotels.taxId,
  address: hotels.address,
  timezone: hotels.timezone,
  currency: hotels.currency,
};

/**
 * Regla de la casa: todo método que toca datos de un hotel recibe el hotelId como primer
 * argumento, y el controlador lo saca de la sesión. Nunca de lo que manda el cliente.
 */
@Injectable()
export class HotelsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async get(hotelId: string): Promise<Hotel> {
    const [hotel] = await this.db
      .select(hotelColumns)
      .from(hotels)
      .where(eq(hotels.id, hotelId))
      .limit(1);
    if (!hotel) throw new NotFoundException(apiError("hotelNotFound", "Hotel no encontrado"));
    return hotel;
  }

  async update(hotelId: string, changes: UpdateHotelInput): Promise<Hotel> {
    const [hotel] = await this.db
      .update(hotels)
      .set(changes)
      .where(eq(hotels.id, hotelId))
      .returning(hotelColumns);
    if (!hotel) throw new NotFoundException(apiError("hotelNotFound", "Hotel no encontrado"));
    return hotel;
  }
}
