import {
  type ApplyImportInput,
  type ApplyImportResult,
  formatReservationCode,
  type ImportCheck,
  type ImportCheckField,
  type ImportRow,
} from "@hostaria/shared";
import { Inject, Injectable } from "@nestjs/common";
import { and, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { reasonOf } from "../common/databaseError.filter.js";
import { type Database, DB } from "../db/client.js";
import { reservationGuests, reservations, rooms, roomTypes } from "../db/schema.js";
import { RoomsService } from "../inventory/rooms.service.js";
import { ReservationsService } from "../reservations/reservations.service.js";
import { AiImportService } from "./aiImport.service.js";
import { fold } from "./spreadsheet.js";

type Upload = { buffer: Buffer; originalname: string; size: number };

/** Lo de aquí que se compara con cada fila del archivo. */
type Stored = {
  id: string;
  code: number;
  source: string;
  ref: string | null;
  guestName: string;
  checkIn: string;
  checkOut: string;
  roomTypeId: string;
  roomId: string | null;
  totalCents: number;
  adults: number;
  children: number;
  status: string;
  hasGuest: boolean;
};

const keyOf = (source: string, reference: string | null) => `${source}:${reference}`;

/**
 * Reimportar y revisar. Se vuelve a leer la exportación del programa anterior (los mismos
 * archivos de la Bienvenida, u otros más nuevos) y se compara con lo que hay en hostar.ia:
 * habitaciones, reservas y huéspedes. Nada cambia hasta que el hotel confirma, y solo cambia
 * lo que elige.
 */
@Injectable()
export class ImportCheckService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly ai: AiImportService,
    private readonly reservations: ReservationsService,
    private readonly rooms: RoomsService,
  ) {}

  async check(hotelId: string, files: Upload[]): Promise<ImportCheck> {
    const { preview, cancelled } = await this.ai.readImport(hotelId, files);
    const [types, roomList] = await Promise.all([
      this.db
        .select({ id: roomTypes.id, name: roomTypes.name, code: roomTypes.code })
        .from(roomTypes),
      this.db.select({ number: rooms.number, roomTypeId: rooms.roomTypeId }).from(rooms),
    ]);
    const typeName = new Map(types.map((type) => [type.id, type.name]));
    const typeByName = new Map(
      types.flatMap((type) => [
        [fold(type.name), type],
        [fold(type.code), type],
      ]),
    );

    // Habitaciones: las del archivo (de su lista o de las reservas) contra las de aquí.
    const here = new Map(roomList.map((room) => [fold(room.number), room]));
    const missingRooms: ImportCheck["rooms"]["missing"] = [];
    const otherType: ImportCheck["rooms"]["otherType"] = [];
    for (const found of preview.roomTypes) {
      const type = typeByName.get(fold(found.name));
      if (!type) continue;
      for (const number of found.roomNumbers) {
        const room = here.get(fold(number));
        if (!room) missingRooms.push({ number, roomTypeId: type.id, type: type.name });
        else if (room.roomTypeId !== type.id)
          otherType.push({
            number,
            file: type.name,
            system: typeName.get(room.roomTypeId) ?? "",
          });
      }
    }

    const stored = await this.stored([
      ...preview.rows.map((row) => row.reference),
      ...cancelled.map((row) => row.reference),
    ]);
    const byKey = new Map(stored.map((row) => [keyOf(row.source, row.ref), row]));
    const summary = (row: Stored) => ({
      id: row.id,
      code: formatReservationCode(row.code),
      reference: row.ref,
      guestName: row.guestName,
      checkIn: row.checkIn,
      checkOut: row.checkOut,
    });

    const result: ImportCheck["reservations"] = {
      created: 0,
      same: 0,
      changed: [],
      cancelled: [],
      notInFile: [],
      withoutRoom: 0,
      withoutGuest: 0,
    };
    const matched = new Set<string>();
    for (const row of preview.rows) {
      const before = byKey.get(keyOf(row.source, row.reference));
      if (!before) {
        result.created++;
        continue;
      }
      matched.add(before.id);
      if (before.status === "cancelled") continue;
      if (!before.roomId && before.status === "confirmed") result.withoutRoom++;
      if (!before.hasGuest) result.withoutGuest++;
      const changes = differences(before, row, typeName);
      if (changes.length) result.changed.push({ ...summary(before), changes });
      else result.same++;
    }
    for (const row of cancelled) {
      const before = byKey.get(keyOf(row.source, row.reference));
      if (!before) continue;
      matched.add(before.id);
      if (before.status === "confirmed") result.cancelled.push(summary(before));
    }

    // Lo de aquí que el archivo no trae: solo en sus fechas (lo anterior o posterior a la
    // exportación no tiene por qué estar).
    const arrivals = preview.rows.map((row) => row.checkIn).sort();
    const [from, to] = [arrivals[0], arrivals.at(-1)];
    if (from && to) {
      const window = await this.db
        .select(storedColumns)
        .from(reservations)
        .where(
          and(
            ne(reservations.status, "cancelled"),
            gte(reservations.checkIn, from),
            lte(reservations.checkIn, to),
          ),
        )
        .orderBy(reservations.checkIn)
        .limit(500);
      result.notInFile = window.filter((row) => !matched.has(row.id)).map(summary);
    }

    return { preview, rooms: { missing: missingRooms, otherType }, reservations: result };
  }

  /**
   * Aplica lo que el hotel eligió: primero las habitaciones que faltan, luego cancela y
   * corrige, y al final importa (lo nuevo se crea; a lo que ya existía se le da habitación y
   * ficha si le faltaban). Cada cambio por su lado: uno que falla no tumba los demás.
   */
  async apply(hotelId: string, input: ApplyImportInput): Promise<ApplyImportResult> {
    const failed: ApplyImportResult["failed"] = [];
    let roomsCreated = 0;
    for (const room of input.createRooms) {
      try {
        await this.rooms.create(hotelId, { ...room, floor: null, active: true });
        roomsCreated++;
      } catch (error) {
        failed.push({ code: room.number, problem: reasonOf(error) });
      }
    }

    let cancelledCount = 0;
    for (const id of input.cancel) {
      try {
        await this.reservations.cancel(hotelId, id);
        cancelledCount++;
      } catch (error) {
        failed.push({ code: id, problem: reasonOf(error) });
      }
    }

    let updated = 0;
    if (input.update.length) {
      const rowsByKey = new Map(input.rows.map((row) => [keyOf(row.source, row.reference), row]));
      const targets = await this.db
        .select(storedColumns)
        .from(reservations)
        .where(inArray(reservations.id, input.update));
      for (const before of targets) {
        const row = rowsByKey.get(keyOf(before.source, before.ref));
        if (!row) continue;
        const code = formatReservationCode(before.code);
        try {
          const fields = new Set(differences(before, row, new Map()).map((change) => change.field));
          const stay = ["checkIn", "checkOut", "roomType", "totalCents"].some((field) =>
            fields.has(field as ImportCheckField),
          );
          if (stay) {
            // El precio del archivo se respeta, como al importar: es lo que el huésped pagó.
            await this.reservations.move(
              hotelId,
              before.id,
              {
                ...(fields.has("checkIn") ? { checkIn: row.checkIn } : {}),
                ...(fields.has("checkOut") ? { checkOut: row.checkOut } : {}),
                ...(fields.has("roomType") ? { roomTypeId: row.roomTypeId } : {}),
                // Si las fechas cambian, la habitación de antes puede no estar libre: se
                // suelta, y la importación le busca otra.
                ...(fields.has("checkIn") || fields.has("checkOut") ? { roomId: null } : {}),
              },
              { totalCents: row.totalCents, revision: null },
            );
          }
          const guest = {
            ...(fields.has("adults") ? { adults: row.adults } : {}),
            ...(fields.has("children") ? { children: row.children } : {}),
            ...(fields.has("guestName") ? { guestName: row.guestName } : {}),
          };
          if (Object.keys(guest).length) await this.reservations.update(hotelId, before.id, guest);
          updated++;
        } catch (error) {
          failed.push({ code, problem: reasonOf(error) });
        }
      }
    }

    const imported = await this.ai.importRows(hotelId, { rows: input.rows });
    return { roomsCreated, updated, cancelled: cancelledCount, import: imported, failed };
  }

  private stored(references: string[]): Promise<Stored[]> {
    const unique = [...new Set(references)];
    if (!unique.length) return Promise.resolve([]);
    return this.db
      .select(storedColumns)
      .from(reservations)
      .where(inArray(reservations.externalRef, unique));
  }
}

const storedColumns = {
  id: reservations.id,
  code: reservations.code,
  source: reservations.source,
  ref: reservations.externalRef,
  guestName: reservations.guestName,
  checkIn: reservations.checkIn,
  checkOut: reservations.checkOut,
  roomTypeId: reservations.roomTypeId,
  roomId: reservations.roomId,
  totalCents: reservations.totalCents,
  adults: reservations.adults,
  children: reservations.children,
  status: reservations.status,
  hasGuest: sql<boolean>`exists (select 1 from ${reservationGuests} where ${reservationGuests.reservationId} = ${reservations.id})`,
};

/** Qué no coincide entre la reserva de aquí y su fila del archivo. */
const differences = (
  before: Stored,
  row: ImportRow,
  typeName: Map<string, string>,
): ImportCheck["reservations"]["changed"][number]["changes"] => {
  const changes: ImportCheck["reservations"]["changed"][number]["changes"] = [];
  const add = (field: ImportCheckField, system: string | number, file: string | number) =>
    changes.push({ field, system: String(system), file: String(file) });
  if (before.checkIn !== row.checkIn) add("checkIn", before.checkIn, row.checkIn);
  if (before.checkOut !== row.checkOut) add("checkOut", before.checkOut, row.checkOut);
  if (before.roomTypeId !== row.roomTypeId)
    add(
      "roomType",
      typeName.get(before.roomTypeId) ?? before.roomTypeId,
      typeName.get(row.roomTypeId) ?? row.roomTypeCode,
    );
  if (before.totalCents !== row.totalCents) add("totalCents", before.totalCents, row.totalCents);
  if (before.adults !== row.adults) add("adults", before.adults, row.adults);
  if (before.children !== row.children) add("children", before.children, row.children);
  if (fold(before.guestName) !== fold(row.guestName))
    add("guestName", before.guestName, row.guestName);
  return changes;
};
