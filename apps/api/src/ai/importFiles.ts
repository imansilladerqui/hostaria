import ExcelJS from "exceljs";
import type { Cell } from "./spreadsheet.js";

/**
 * Leer lo que exporte cualquier PMS, tal cual llegue: todas las pestañas, CSV con cualquier
 * codificación y separador, y títulos o filtros encima de las cabeceras. No decide qué es
 * cada hoja ni cada columna (eso viene después): solo deja cada tabla limpia, con sus
 * cabeceras de verdad y sus filas.
 */

export type Table = {
  /** El archivo y la pestaña de donde sale, para enseñárselo al hotel. */
  file: string;
  sheet: string;
  /** La fila del archivo (desde 1) donde están las cabeceras. */
  headerLine: number;
  headers: string[];
  rows: Cell[][];
  /** La fila del archivo de cada fila de `rows`, para decir «la fila 14 está mal». */
  lines: number[];
  /** Lo que había encima de las cabeceras: título del informe, fechas, filtros. */
  preamble: string[];
};

/** Filas que se miran para buscar las cabeceras: los informes no suelen poner más título. */
const HEADER_SEARCH_ROWS = 25;

/** Un archivo que no se puede leer, con su código de error para la web. */
export class UnsupportedFileError extends Error {
  constructor(
    readonly code: "fileOldExcel" | "filePdf" | "fileUnreadable",
    message: string,
  ) {
    super(message);
  }
}

const isEmpty = (cell: Cell) => cell === null || String(cell).trim() === "";
const filled = (row: Cell[]) => row.filter((cell) => !isEmpty(cell)).length;
const looksLikeText = (cell: Cell) =>
  typeof cell === "string" &&
  /\p{L}/u.test(cell) &&
  // «10/03/2027» o «1.234,56 €» son datos, no nombres de columna.
  !/^\s*[\d\s.,:/-]+\s*(€|eur)?\s*$/i.test(cell);

/**
 * La fila de cabeceras: la primera con casi tantas celdas como la tabla, casi todas texto, y
 * con datos debajo. Lo de arriba (una celda con el título, «Desde: 01/01/2027») no cuenta.
 */
export const findHeaderRow = (grid: Cell[][]): number => {
  const window = grid.slice(0, HEADER_SEARCH_ROWS);
  const widest = Math.max(0, ...grid.slice(0, HEADER_SEARCH_ROWS * 4).map(filled));
  if (widest === 0) return -1;
  const needed = Math.max(2, Math.ceil(widest * 0.6));
  for (let index = 0; index < window.length; index++) {
    const row = window[index] ?? [];
    const count = filled(row);
    if (count < needed) continue;
    const texts = row.filter(looksLikeText).length;
    if (texts < count * 0.7) continue;
    // Una fila de datos con mucho texto (nombre, tipo, canal) también pasaría: las cabeceras
    // no se repiten, y debajo tiene que haber algo.
    const below = grid.slice(index + 1).find((next) => filled(next) > 0);
    if (!below) continue;
    return index;
  }
  // Sin nada que parezca cabeceras: la primera fila con datos, como hasta ahora.
  return grid.findIndex((row) => filled(row) > 0);
};

/** Nombres únicos: dos columnas «Importe» pasan a «Importe» e «Importe (2)». */
const uniqueHeaders = (row: Cell[], width: number) => {
  const seen = new Map<string, number>();
  return Array.from({ length: width }, (_, index) => {
    const base =
      String(row[index] ?? "")
        .replace(/\s+/g, " ")
        .trim() || `Columna ${index + 1}`;
    const times = (seen.get(base) ?? 0) + 1;
    seen.set(base, times);
    return times === 1 ? base : `${base} (${times})`;
  });
};

const toTable = (grid: Cell[][], file: string, sheet: string, maxRows: number): Table | null => {
  const headerIndex = findHeaderRow(grid);
  if (headerIndex < 0) return null;
  const headerRow = grid[headerIndex] ?? [];
  const body = grid.slice(headerIndex + 1);
  const width = Math.max(
    headerRow.length - [...headerRow].reverse().findIndex((cell) => !isEmpty(cell)),
    ...body.slice(0, 200).map((row) => row.length),
  );
  const headers = uniqueHeaders(headerRow, width);
  const headerKey = headerRow.map((cell) => String(cell ?? "").trim()).join("|");
  const kept = body
    .map((row, index) => ({ row, line: headerIndex + 2 + index }))
    .filter(({ row }) => filled(row) > 0)
    // Los informes por páginas repiten las cabeceras: fuera.
    .filter(({ row }) => row.map((cell) => String(cell ?? "").trim()).join("|") !== headerKey)
    .slice(0, maxRows);
  const rows = kept.map(({ row }) =>
    Array.from({ length: width }, (_, index) => row[index] ?? null),
  );
  if (!rows.length) return null;
  return {
    file,
    sheet,
    headerLine: headerIndex + 1,
    headers,
    rows,
    lines: kept.map(({ line }) => line),
    preamble: grid
      .slice(0, headerIndex)
      .map((row) =>
        row
          .filter((cell) => !isEmpty(cell))
          .map(String)
          .join(" "),
      )
      .filter(Boolean),
  };
};

// ─── Texto: CSV, TSV y su codificación ─────────────────────────────────────

/**
 * Bytes → texto. UTF-8 si lo es de verdad; UTF-16 si trae su marca (el «Texto Unicode» de
 * Excel); y si no, Windows-1252, que es lo que guarda el Excel español en «CSV».
 */
export const decodeText = (bytes: Buffer): string => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
};

const SEPARATORS = [";", ",", "\t", "|"] as const;

/** Cuántas veces sale el separador en una línea, sin contar lo que va entre comillas. */
const countOutsideQuotes = (line: string, separator: string) => {
  let count = 0;
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === separator) count++;
  }
  return count;
};

/**
 * El separador que sale el mismo número de veces en casi todas las líneas: la coma de
 * «1.234,56» sale en unas sí y en otras no, el separador de verdad en todas.
 */
export const detectSeparator = (text: string): string => {
  const lines = text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .slice(0, 50);
  let best: { separator: string; score: number } = { separator: ",", score: -1 };
  for (const separator of SEPARATORS) {
    const counts = lines.map((line) => countOutsideQuotes(line, separator)).filter((n) => n > 0);
    if (!counts.length) continue;
    const frequency = new Map<number, number>();
    for (const count of counts) frequency.set(count, (frequency.get(count) ?? 0) + 1);
    const [mode, times] = [...frequency].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] ?? [0, 0];
    const score = times * Math.min(mode, 50);
    if (score > best.score) best = { separator, score };
  }
  return best.separator;
};

export const parseDelimited = (text: string, separator = detectSeparator(text)): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.trim() === "") {
      field = "";
      quoted = true;
    } else if (char === separator) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
};

const textGrid = (text: string): Cell[][] =>
  parseDelimited(text).map((row) => row.map((cell) => (cell.trim() === "" ? null : cell.trim())));

// ─── Excel ─────────────────────────────────────────────────────────────────

/** Lo que exceljs devuelve en una celda (texto enriquecido, fórmulas, enlaces) → un valor simple. */
const plain = (value: ExcelJS.CellValue): Cell => {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.trim() === "" ? null : value;
  if (typeof value === "number" || value instanceof Date) return value;
  if (typeof value === "boolean") return value ? "sí" : "no";
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((part) => part.text).join("");
    if ("result" in value) return plain(value.result as ExcelJS.CellValue);
    if ("text" in value) return String(value.text);
    if ("error" in value) return null;
  }
  return String(value);
};

const xlsxGrids = async (bytes: Buffer) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  return workbook.worksheets
    .filter((sheet) => sheet.state === "visible" || sheet.state === undefined)
    .map((sheet) => {
      const grid: Cell[][] = [];
      sheet.eachRow({ includeEmpty: true }, (row, number) => {
        const values = row.values as ExcelJS.CellValue[];
        // exceljs empieza en la columna 1 (la posición 0 viene vacía) y se salta filas vacías.
        grid[number - 1] = values.slice(1).map(plain);
      });
      return { name: sheet.name, grid: Array.from(grid, (row) => row ?? []) };
    });
};

// ─── «.xls» que no son Excel binario ───────────────────────────────────────

const decodeEntities = (text: string) =>
  text
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&amp;/g, "&");

const stripTags = (html: string) =>
  decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " "),
  ).trim();

/**
 * Muchos PMS «exportan a Excel» una tabla HTML con extensión .xls. Cada <table> es una hoja.
 * Las celdas con colspan se repiten vacías para que las columnas sigan cuadrando.
 */
const htmlGrids = (html: string) =>
  [...html.matchAll(/<table[\s\S]*?<\/table>/gi)].map((table, index) => ({
    name: `Tabla ${index + 1}`,
    grid: [...table[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((tr) =>
      [...tr[0].matchAll(/<t([dh])([^>]*)>([\s\S]*?)<\/t\1>/gi)].flatMap((cell) => {
        const value = stripTags(cell[3] ?? "");
        const span = Number(/colspan\s*=\s*["']?(\d+)/i.exec(cell[2] ?? "")?.[1] ?? 1);
        return [value || null, ...Array.from({ length: Math.min(span, 50) - 1 }, () => null)];
      }),
    ),
  }));

/** «Hoja de cálculo XML 2003»: otra forma de .xls que no es binaria. */
const spreadsheetMlGrids = (xml: string) =>
  [...xml.matchAll(/<(?:ss:)?Worksheet\b([^>]*)>([\s\S]*?)<\/(?:ss:)?Worksheet>/gi)].map(
    (sheet, index) => ({
      name: decodeEntities(/Name="([^"]*)"/i.exec(sheet[1] ?? "")?.[1] ?? `Hoja ${index + 1}`),
      grid: [
        ...(sheet[2] ?? "").matchAll(/<(?:ss:)?Row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:ss:)?Row>)/gi),
      ].map((row) => {
        const cells: Cell[] = [];
        for (const cell of (row[1] ?? "").matchAll(
          /<(?:ss:)?Cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:ss:)?Cell>)/gi,
        )) {
          const at = /Index="(\d+)"/i.exec(cell[1] ?? "")?.[1];
          if (at) while (cells.length < Number(at) - 1) cells.push(null);
          const data = /<(?:ss:)?Data\b[^>]*Type="(\w+)"[^>]*>([\s\S]*?)<\/(?:ss:)?Data>/i.exec(
            cell[2] ?? "",
          );
          const value = data ? stripTags(data[2] ?? "") : "";
          cells.push(
            !value
              ? null
              : data?.[1] === "Number" && Number.isFinite(Number(value))
                ? Number(value)
                : value,
          );
        }
        return cells;
      }),
    }),
  );

// ─── Entrada ───────────────────────────────────────────────────────────────

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const PDF = [0x25, 0x50, 0x44, 0x46];
const startsWith = (bytes: Buffer, magic: number[]) => magic.every((byte, i) => bytes[i] === byte);

/**
 * Un archivo → sus tablas. Se mira lo que ES el archivo, no su extensión: un «.xls» puede ser
 * HTML, XML o un .xlsx renombrado, y un «.txt» un CSV. Los que no se pueden leer avisan con
 * qué hacer, en castellano.
 */
export const readTables = async (
  bytes: Buffer,
  file: string,
  maxRows: number,
): Promise<Table[]> => {
  let sheets: { name: string; grid: Cell[][] }[];
  if (startsWith(bytes, ZIP)) {
    sheets = await xlsxGrids(bytes);
  } else if (startsWith(bytes, OLE)) {
    throw new UnsupportedFileError(
      "fileOldExcel",
      "Es un Excel antiguo (.xls). Ábrelo en Excel y guárdalo como .xlsx, o expórtalo en CSV",
    );
  } else if (startsWith(bytes, PDF)) {
    throw new UnsupportedFileError(
      "filePdf",
      "Es un PDF: de ahí no se pueden sacar las filas. Expórtalo en Excel o CSV desde tu programa",
    );
  } else {
    const text = decodeText(bytes);
    const head = text.slice(0, 2000).toLowerCase();
    if (
      head.includes("<?mso-application") ||
      head.includes("urn:schemas-microsoft-com:office:spreadsheet")
    )
      sheets = spreadsheetMlGrids(text);
    else if (/<(html|table)\b/.test(head)) sheets = htmlGrids(text);
    else if (text.includes("\u0000"))
      throw new UnsupportedFileError("fileUnreadable", "No es una hoja de cálculo");
    else sheets = [{ name: file.replace(/\.[^.]+$/, ""), grid: textGrid(text) }];
  }
  return sheets
    .map((sheet) => toTable(sheet.grid, file, sheet.name, maxRows))
    .filter((table): table is Table => table !== null);
};
