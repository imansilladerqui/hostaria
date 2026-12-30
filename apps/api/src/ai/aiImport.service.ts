import {
  GUEST_IMPORT_FIELDS,
  IMPORT_FIELDS,
  IMPORT_MAX_FILES,
  IMPORT_MAX_ROWS,
  IMPORT_MAX_TOTAL_BYTES,
  type ImportPreview,
  type ImportReservationsInput,
  type ImportResult,
  type ImportRow,
  type IsoDate,
  REQUIRED_IMPORT_FIELDS,
  ROOM_IMPORT_FIELDS,
  stayNights,
} from "@hostaria/shared";
import { Inject, Injectable, UnprocessableEntityException } from "@nestjs/common";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { reasonOf } from "../common/databaseError.filter.js";
import { type Database, DB } from "../db/client.js";
import {
  dailyRates,
  ratePlans,
  reservations,
  rooms as roomsTable,
  roomTypes,
} from "../db/schema.js";
import { ReservationsService } from "../reservations/reservations.service.js";
import { type ColumnsAnswer } from "./aiClient.js";
import { AiGateway } from "./aiGateway.js";
import { anonymousSample, PersonalData } from "./aiPrivacy.js";
import { attachGuests, mergeRooms, readGuests, readRooms } from "./importExtras.js";
import { readTables, type Table, UnsupportedFileError } from "./importFiles.js";
import { convertRows, detectRoomTypes, fold, templateMapping } from "./spreadsheet.js";

/** Un archivo subido: lo que necesita la importación de lo que entrega multer. */
export type Upload = { buffer: Buffer; originalname: string; size: number };

/**
 * Importar desde el programa anterior: leer los archivos (con la IA del hotel para entender
 * columnas y tipos) y crear reservas, huéspedes, habitaciones y precios. Va aparte del chat:
 * cambia por otras razones (formatos de exportación, reglas de importación).
 */
@Injectable()
export class AiImportService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly reservations: ReservationsService,
    private readonly gateway: AiGateway,
  ) {}

  async previewImport(hotelId: string, files: Upload[]): Promise<ImportPreview> {
    return (await this.readImport(hotelId, files)).preview;
  }

  /**
   * Lee los archivos y deja la vista previa; además, las canceladas que traían (con su
   * localizador), que la reimportación compara con lo que sigue vivo aquí.
   */
  async readImport(hotelId: string, files: Upload[]) {
    if (!files.length)
      throw new UnprocessableEntityException(apiError("fileMissing", "Falta el archivo"));
    if (files.length > IMPORT_MAX_FILES) {
      throw new UnprocessableEntityException(
        apiError("importTooManyFiles", `Como mucho ${IMPORT_MAX_FILES} archivos a la vez`),
      );
    }
    if (files.reduce((total, file) => total + file.size, 0) > IMPORT_MAX_TOTAL_BYTES) {
      throw new UnprocessableEntityException(
        apiError("fileTooLarge", "Los archivos pesan demasiado juntos"),
      );
    }
    const tables: Table[] = [];
    for (const file of files) {
      if (!/\.(xlsx|xls|csv|tsv|txt)$/i.test(file.originalname)) {
        throw new UnprocessableEntityException(
          apiError("fileType", "Sube un .xlsx, .xls, .csv o .txt", { file: file.originalname }),
        );
      }
      try {
        tables.push(...(await readTables(file.buffer, file.originalname, IMPORT_MAX_ROWS)));
      } catch (error) {
        const [code, message] =
          error instanceof UnsupportedFileError
            ? [error.code, error.message]
            : ["fileUnreadable", "No se puede leer el archivo"];
        throw new UnprocessableEntityException(
          apiError(code, message, { file: file.originalname }),
        );
      }
    }
    if (!tables.length) {
      throw new UnprocessableEntityException(apiError("fileEmpty", "El archivo no tiene filas"));
    }
    // Con varios archivos, cada pestaña se nombra «archivo › pestaña»: dos «Hoja1» no se confunden.
    const several = files.length > 1;
    const label = (table: Table) => (several ? `${table.file} › ${table.sheet}` : table.sheet);
    const byLabel = new Map(tables.map((table) => [label(table), table]));
    // Nuestra plantilla se lee sin IA: ya sabemos qué es cada columna. Lo demás, con la IA del
    // hotel: cada PMS exporta con sus archivos, pestañas y nombres de columna, y es la IA la
    // que dice cuál lista reservas, cuál huéspedes y cuál habitaciones, y que «F. entrada» es
    // la llegada. Solo ve cabeceras y cinco filas de cada pestaña. Sin IA conectada, withAi
    // responde 409.
    const template = tables
      .map((table) => ({ table, mapping: templateMapping(table.headers) }))
      .find((candidate) => candidate.mapping);
    const answer: ColumnsAnswer = template?.mapping
      ? { sheet: label(template.table), mapping: template.mapping, guests: null, rooms: null }
      : await this.gateway.withAi({ hotelId, userId: null, kind: "import" }, (client) =>
          client.mapColumns({
            sheets: tables.map((table) => ({
              name: label(table),
              headers: table.headers,
              // Sin datos de nadie: la IA solo ve qué forma tiene cada columna.
              sample: anonymousSample(
                table.headers,
                table.rows.map((row) =>
                  row.map((cell) =>
                    cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell ?? ""),
                  ),
                ),
                5,
              ),
              preamble: table.preamble.map((line) => new PersonalData().hideText(line)),
              rows: table.rows.length,
            })),
          }),
        );
    const sheet = answer.sheet ? byLabel.get(answer.sheet) : undefined;
    if (!sheet) {
      throw new UnprocessableEntityException(
        apiError("importNoReservations", "No hay ninguna pestaña de reservas en el archivo"),
      );
    }
    // Solo cabeceras de la pestaña elegida, y cada una una vez: el modelo no puede inventarse
    // columnas.
    const only = <F extends string>(
      table: Table,
      fields: readonly F[],
      chosen: Partial<Record<F, string | null>>,
    ) => {
      const used = new Set<string>();
      return Object.fromEntries(
        fields.map((field) => {
          const header = chosen[field];
          if (!header || !table.headers.includes(header) || used.has(header)) return [field, null];
          used.add(header);
          return [field, header];
        }),
      ) as Record<F, string | null>;
    };
    const mapping = only(sheet, IMPORT_FIELDS, answer.mapping);
    const missing = REQUIRED_IMPORT_FIELDS.filter((field) => !mapping[field]);
    if (missing.length) {
      throw new UnprocessableEntityException(
        apiError("importColumnsMissing", "Faltan columnas imprescindibles", { fields: missing }),
      );
    }
    const other = (pick: { sheet: string } | null) => {
      const table = pick ? byLabel.get(pick.sheet) : undefined;
      return table && table !== sheet ? table : undefined;
    };
    const guestTable = other(answer.guests);
    const roomTable = other(answer.rooms);
    const types = await this.db
      .select({ id: roomTypes.id, code: roomTypes.code, name: roomTypes.name })
      .from(roomTypes);
    const converted = convertRows(sheet, mapping, types);
    const joined =
      guestTable && answer.guests
        ? attachGuests(
            converted.rows,
            readGuests(guestTable, only(guestTable, GUEST_IMPORT_FIELDS, answer.guests.mapping)),
          )
        : { rows: converted.rows, matched: 0 };
    const roomList =
      roomTable && answer.rooms
        ? readRooms(roomTable, only(roomTable, ROOM_IMPORT_FIELDS, answer.rooms.mapping))
        : [];
    const known = new Set(types.flatMap((type) => [fold(type.name), fold(type.code)]));
    const preview: ImportPreview = {
      sheet: { file: sheet.file, name: label(sheet), headerLine: sheet.headerLine },
      otherSheets: tables
        .filter((table) => table !== sheet && table !== guestTable && table !== roomTable)
        .map(label),
      guestsSheet: guestTable
        ? { file: guestTable.file, name: label(guestTable), matched: joined.matched }
        : null,
      roomsSheet: roomTable
        ? { file: roomTable.file, name: label(roomTable), rooms: roomList.length }
        : null,
      mapping,
      headers: sheet.headers,
      rows: joined.rows,
      roomTypes: mergeRooms(detectRoomTypes(sheet, mapping, types), roomList, (name) =>
        known.has(fold(name)),
      ),
      rejected: converted.rejected,
      ignored: converted.ignored,
    };
    return { preview, cancelled: converted.cancelled, roomList };
  }

  /**
   * Cada fila es una reserva ya vendida: entra con su precio y, si no hay sitio, marcada como
   * overbooking (igual que las de los portales). Cada una en su SAVEPOINT: una fila mala no
   * tumba las demás. Repetir la importación no duplica (misma referencia y origen).
   */
  async importRows(hotelId: string, input: ImportReservationsInput): Promise<ImportResult> {
    const [plan] = await this.db
      .select({ id: ratePlans.id })
      .from(ratePlans)
      .where(eq(ratePlans.active, true))
      .orderBy(asc(ratePlans.createdAt))
      .limit(1);
    if (!plan) {
      throw new UnprocessableEntityException(
        apiError("noRatePlan", "Crea antes un plan de tarifas"),
      );
    }
    const result: ImportResult = { created: 0, skipped: 0, overbooked: [], failed: [] };
    // Lo ya importado, en una sola consulta: con 2.000 filas, una por fila serían 2.000 viajes.
    const refs = [...new Set(input.rows.map((row) => row.reference))];
    const previous = new Map(
      (
        await this.db
          .select({
            id: reservations.id,
            source: reservations.source,
            ref: reservations.externalRef,
            roomId: reservations.roomId,
            status: reservations.status,
          })
          .from(reservations)
          .where(inArray(reservations.externalRef, refs))
      ).map((row) => [`${row.source}:${row.ref}`, row]),
    );
    const existing = new Set(previous.keys());
    // Las habitaciones se reparten antes de crear nada: primero las filas que traen su número
    // del Excel (para que nadie se lo quite), luego el resto por orden de llegada.
    const rooms = await this.roomPlanner(input.rows);
    const needsRoom = input.rows.filter((row) => {
      const before = previous.get(`${row.source}:${row.reference}`);
      return !before || (!before.roomId && before.status === "confirmed");
    });
    const planned = new Map<number, string | null>();
    for (const row of [...needsRoom].sort(
      (a, b) => Number(!a.roomNumber) - Number(!b.roomNumber) || a.checkIn.localeCompare(b.checkIn),
    )) {
      if (!planned.has(row.line)) planned.set(row.line, rooms.pick(row));
    }
    const imported: { roomTypeId: string; checkIn: IsoDate; checkOut: IsoDate }[] = [];
    for (const row of input.rows) {
      const key = `${row.source}:${row.reference}`;
      if (existing.has(key)) {
        result.skipped++;
        // Importada antes sin habitación (o de una versión que no las asignaba): ahora se le da.
        const before = previous.get(key);
        previous.delete(key);
        if (before && before.status !== "cancelled") {
          await this.reservations
            .linkHolder(hotelId, before.id, {
              name: row.guestName,
              email: row.guestEmail,
              phone: row.guestPhone,
              details: row.guest,
            })
            .catch(() => null);
        }
        if (before && !before.roomId && before.status === "confirmed") {
          const roomId = planned.get(row.line);
          // Si el Planning ya cambió desde entonces y no cabe, se queda como estaba.
          if (roomId)
            await this.reservations.move(hotelId, before.id, { roomId }).catch(() => null);
        }
        continue;
      }
      // Dos filas iguales en el mismo Excel: la segunda también se salta.
      existing.add(key);
      try {
        const created = await this.reservations.createImported(
          hotelId,
          {
            roomTypeId: row.roomTypeId,
            roomId: planned.get(row.line) ?? null,
            ratePlanId: plan.id,
            checkIn: row.checkIn,
            checkOut: row.checkOut,
            adults: row.adults,
            children: row.children,
            guestName: row.guestName,
            guestEmail: row.guestEmail,
            guestPhone: row.guestPhone,
            notes: row.notes,
            source: row.source,
            externalRef: row.reference,
          },
          { totalCents: row.totalCents, revision: null },
          {
            name: row.guestName,
            email: row.guestEmail,
            phone: row.guestPhone,
            details: row.guest,
          },
        );
        result.created++;
        imported.push({ roomTypeId: row.roomTypeId, checkIn: row.checkIn, checkOut: row.checkOut });
        if (created.overbooked.length) {
          result.overbooked.push({ line: row.line, code: created.code });
        }
      } catch (error) {
        result.failed.push({ line: row.line, problem: reasonOf(error) });
      }
    }
    await this.reservations.markImported(hotelId, imported);
    await this.fillRates(hotelId, plan.id, input.rows);
    return result;
  }

  /**
   * Los precios del archivo pasan al calendario de tarifas: cada noche de cada tipo que tocan
   * las reservas importadas, sin precio todavía, recibe el precio medio por noche que pagaron
   * esas reservas. Así mover o acortar una reserva importada (o vender esas noches) tiene con
   * qué calcular. Lo que el hotel ya puso en el calendario no se toca.
   */
  private async fillRates(hotelId: string, ratePlanId: string, rows: ImportRow[]) {
    const nightly = new Map<
      string,
      { roomTypeId: string; date: IsoDate; sum: number; count: number }
    >();
    for (const row of rows) {
      const nights = stayNights(row.checkIn, row.checkOut);
      if (!nights.length) continue;
      const perNight = Math.round(row.totalCents / nights.length);
      for (const date of nights) {
        const key = `${row.roomTypeId}:${date}`;
        const entry = nightly.get(key) ?? { roomTypeId: row.roomTypeId, date, sum: 0, count: 0 };
        entry.sum += perNight;
        entry.count++;
        nightly.set(key, entry);
      }
    }
    const values = [...nightly.values()].map((entry) => ({
      hotelId,
      ratePlanId,
      roomTypeId: entry.roomTypeId,
      date: entry.date,
      amountCents: Math.max(1, Math.round(entry.sum / entry.count)),
    }));
    for (let start = 0; start < values.length; start += 1000) {
      await this.db
        .insert(dailyRates)
        .values(values.slice(start, start + 1000))
        .onConflictDoNothing();
    }
  }

  /**
   * Qué habitación le toca a cada fila importada. Primero la que traía en el Excel, si existe,
   * es de ese tipo y está libre; si no, la primera libre de su tipo; si no hay, ninguna (queda
   * en la cola de «sin habitación» del Planning, o como overbooking). Lo ocupado se lleva en
   * memoria: las reservas que ya había en esas fechas y las que se van asignando.
   */
  private async roomPlanner(rows: ImportRow[]) {
    const stays = rows.flatMap((row) => [row.checkIn, row.checkOut]).sort();
    const from = stays[0] ?? "0000-01-01";
    const to = stays.at(-1) ?? "9999-12-31";
    const [list, taken] = await Promise.all([
      this.db
        .select({ id: roomsTable.id, number: roomsTable.number, type: roomsTable.roomTypeId })
        .from(roomsTable)
        .where(eq(roomsTable.active, true)),
      this.db
        .select({
          roomId: reservations.roomId,
          from: reservations.checkIn,
          to: reservations.checkOut,
        })
        .from(reservations)
        .where(
          and(
            sql`${reservations.roomId} is not null`,
            sql`${reservations.status} <> 'cancelled'`,
            gt(reservations.checkOut, from),
            sql`${reservations.checkIn} < ${to}`,
          ),
        ),
    ]);
    list.sort((a, b) => a.number.localeCompare(b.number, "es", { numeric: true }));
    const busy = new Map<string, { from: string; to: string }[]>();
    const hold = (roomId: string, stay: { from: string; to: string }) =>
      busy.set(roomId, [...(busy.get(roomId) ?? []), stay]);
    for (const stay of taken) if (stay.roomId) hold(stay.roomId, stay);
    const free = (roomId: string, row: ImportRow) =>
      !(busy.get(roomId) ?? []).some((stay) => stay.from < row.checkOut && row.checkIn < stay.to);
    return {
      pick: (row: ImportRow): string | null => {
        const ofType = list.filter((room) => room.type === row.roomTypeId);
        const wanted = row.roomNumber ? fold(row.roomNumber) : null;
        const room =
          ofType.find(
            (candidate) => fold(candidate.number) === wanted && free(candidate.id, row),
          ) ?? ofType.find((candidate) => free(candidate.id, row));
        if (!room) return null;
        hold(room.id, { from: row.checkIn, to: row.checkOut });
        return room.id;
      },
    };
  }
}
