import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  decodeText,
  detectSeparator,
  findHeaderRow,
  readTables,
  UnsupportedFileError,
} from "./importFiles.js";

/**
 * Exportaciones de ejemplo con la forma que documenta cada PMS. Se construyen aquí, byte a
 * byte, como las escribiría el programa: no hay ningún archivo real de un hotel.
 */

const xlsx = async (sheets: Record<string, (string | number | Date | null)[][]>) => {
  const workbook = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) workbook.addWorksheet(name).addRows(rows);
  return Buffer.from(await workbook.xlsx.writeBuffer());
};

/** Mews: un .xlsx con «Parameters» delante y las reservas en otra pestaña. */
const mewsExport = () =>
  xlsx({
    Parameters: [
      ["Report", "Reservation report"],
      ["Filter", "Created"],
      ["Interval", "01/01/2027 - 31/03/2027"],
      ["Time zone", "Europe/Madrid"],
    ],
    Reservations: [
      ["Number", "State", "Customer", "Arrival", "Departure", "Space category", "Total amount"],
      [
        "1043",
        "Confirmed",
        "Ana López",
        new Date("2027-03-10"),
        new Date("2027-03-12"),
        "Doble",
        240,
      ],
      [
        "1044",
        "Canceled",
        "John Smith",
        new Date("2027-03-11"),
        new Date("2027-03-14"),
        "Suite",
        600,
      ],
      [
        "1045",
        "Started",
        "Marie Dubois",
        new Date("2027-03-09"),
        new Date("2027-03-11"),
        "Doble",
        210,
      ],
    ],
    "Age categories": [
      ["Category", "Count"],
      ["Adult", 6],
    ],
  });

describe("leer cualquier exportación", () => {
  it("Mews: lee todas las pestañas, también la de filtros que va delante", async () => {
    const bytes = await mewsExport();
    const tables = await readTables(bytes, "mews.xlsx", 2000);
    expect(tables.map((table) => table.sheet)).toEqual([
      "Parameters",
      "Reservations",
      "Age categories",
    ]);
    const reservations = tables[1];
    expect(reservations?.headers).toContain("State");
    expect(reservations?.rows).toHaveLength(3);

    // Las filas recuerdan su línea en el archivo: la cabecera está en la 1.
    expect(reservations?.lines).toEqual([2, 3, 4]);
  });

  it("Avirato: CSV de Excel español, en Windows-1252, con «;» y un título encima", async () => {
    const text = [
      "Listado de reservas;;;;",
      "Hotel El Paraíso;;;;",
      "Desde: 01/03/2027  Hasta: 31/03/2027;;;;",
      ";;;;",
      "Localizador;Huésped;Entrada;Salida;Importe",
      "A-77;Íñigo Muñoz;10/03/2027;12/03/2027;1.234,56 €",
      "A-78;Begoña Pérez;11/03/2027;13/03/2027;180,00 €",
      "Total;;;;1.414,56 €",
    ].join("\r\n");
    const bytes = Buffer.from(text.replace(/€/g, "\x80"), "latin1"); // Windows-1252: el € es 0x80.
    const [table] = await readTables(bytes, "reservas.csv", 2000);

    expect(table?.headerLine).toBe(5);
    expect(table?.headers).toEqual(["Localizador", "Huésped", "Entrada", "Salida", "Importe"]);
    expect(table?.preamble).toEqual([
      "Listado de reservas",
      "Hotel El Paraíso",
      "Desde: 01/03/2027  Hasta: 31/03/2027",
    ]);
    expect(table?.rows[0]).toEqual([
      "A-77",
      "Íñigo Muñoz",
      "10/03/2027",
      "12/03/2027",
      "1.234,56 €",
    ]);
    // La fila de totales llega como una fila más: decidir que no es una reserva es del paso siguiente.
    expect(table?.rows).toHaveLength(3);
  });

  it("Ulyses: «Excel» que en realidad es una tabla HTML con extensión .xls", async () => {
    const html = `<html><head><meta charset="utf-8"></head><body>
      <table><tr><td colspan="4"><b>Reservas &amp; folios</b></td></tr>
      <tr><th>Reserva</th><th>Cliente</th><th>Llegada</th><th>Habitación</th></tr>
      <tr><td>U-1</td><td>Jos&eacute; Ruiz</td><td>10/03/2027</td><td>101</td></tr>
      <tr><td>U-2</td><td>Lucía&nbsp;Gil</td><td>11/03/2027</td><td>102</td></tr></table></body></html>`;
    const [table] = await readTables(Buffer.from(html), "folios.xls", 2000);
    expect(table?.headers).toEqual(["Reserva", "Cliente", "Llegada", "Habitación"]);
    expect(table?.preamble).toEqual(["Reservas & folios"]);
    expect(table?.rows[1]).toEqual(["U-2", "Lucía Gil", "11/03/2027", "102"]);
  });

  it("Hoja de cálculo XML 2003, otra forma de .xls", async () => {
    const xml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?>
      <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
        xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
      <Worksheet ss:Name="Habitaciones"><Table>
        <Row><Cell><Data ss:Type="String">Número</Data></Cell><Cell><Data ss:Type="String">Tipo</Data></Cell><Cell><Data ss:Type="String">Planta</Data></Cell></Row>
        <Row><Cell><Data ss:Type="Number">101</Data></Cell><Cell><Data ss:Type="String">Doble</Data></Cell><Cell ss:Index="3"><Data ss:Type="Number">1</Data></Cell></Row>
        <Row><Cell><Data ss:Type="Number">201</Data></Cell><Cell ss:Index="3"><Data ss:Type="Number">2</Data></Cell></Row>
      </Table></Worksheet></Workbook>`;
    const [table] = await readTables(Buffer.from(xml), "habitaciones.xls", 2000);
    expect(table?.sheet).toBe("Habitaciones");
    expect(table?.rows).toEqual([
      [101, "Doble", 1],
      [201, null, 2],
    ]);
  });

  it("«Texto Unicode» de Excel: UTF-16 con tabuladores", async () => {
    const text = "\uFEFFNombre\tPaís\tEmail\nZoë Ångström\tSuecia\tzoe@example.test\n";
    const [table] = await readTables(Buffer.from(text, "utf16le"), "huespedes.txt", 2000);
    expect(table?.headers).toEqual(["Nombre", "País", "Email"]);
    expect(table?.rows[0]?.[0]).toBe("Zoë Ångström");
  });

  it("un .xlsx con extensión .xls también se lee: manda lo que es el archivo", async () => {
    const bytes = await xlsx({
      Hoja1: [
        ["Tipo", "Precio"],
        ["Doble", 90],
      ],
    });
    const [table] = await readTables(bytes, "tarifas.xls", 2000);
    expect(table?.rows).toEqual([["Doble", 90]]);
  });

  it("los informes por páginas repiten cabeceras, y dos columnas pueden llamarse igual", async () => {
    const text = [
      "Fecha,Importe,Importe,",
      "10/03/2027,90,10",
      "Fecha,Importe,Importe,",
      "11/03/2027,95,12",
    ].join("\n");
    const [table] = await readTables(Buffer.from(text), "caja.csv", 2000);
    expect(table?.headers).toEqual(["Fecha", "Importe", "Importe (2)", "Columna 4"]);
    expect(table?.rows).toHaveLength(2);
  });

  it("corta en el máximo de filas", async () => {
    const lines = ["Nombre;Noches", ...Array.from({ length: 30 }, (_, i) => `Huésped ${i};2`)];
    const [table] = await readTables(Buffer.from(lines.join("\n")), "muchas.csv", 10);
    expect(table?.rows).toHaveLength(10);
  });

  it("explica qué hacer con un Excel antiguo binario o un PDF", async () => {
    const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    await expect(readTables(ole, "viejo.xls", 2000)).rejects.toThrow(/guárdalo como \.xlsx/);
    await expect(readTables(Buffer.from("%PDF-1.7"), "x.pdf", 2000)).rejects.toBeInstanceOf(
      UnsupportedFileError,
    );
  });
});

describe("las piezas", () => {
  it("UTF-8 si lo es; si no, Windows-1252", () => {
    expect(decodeText(Buffer.from("\uFEFFcañón", "utf8"))).toBe("cañón");
    expect(decodeText(Buffer.from([0x63, 0x61, 0xf1, 0xf3, 0x6e, 0x20, 0x80]))).toBe("cañón €");
  });

  it("el separador es el que se repite igual en cada línea, no la coma decimal", () => {
    expect(detectSeparator("a;b;c\n1,5;2,5;3\n4;5,25;6")).toBe(";");
    expect(detectSeparator('a,b\n"x; y",2')).toBe(",");
    expect(detectSeparator("a\tb\tc\n1\t2\t3")).toBe("\t");
    expect(detectSeparator("a|b|c\n1|2|3")).toBe("|");
  });

  it("las cabeceras no son el título ni una fila de datos", () => {
    expect(
      findHeaderRow([
        ["Informe de ocupación"],
        [],
        ["Habitación", "Tipo", "Estado"],
        ["101", "Doble", "Libre"],
      ]),
    ).toBe(2);
    // Sin nada que parezca cabeceras, la primera fila con datos.
    expect(findHeaderRow([[], ["1", "2"], ["3", "4"]])).toBe(1);
    expect(findHeaderRow([[], []])).toBe(-1);
  });
});
