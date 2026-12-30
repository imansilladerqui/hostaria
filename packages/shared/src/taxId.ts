import { z } from "zod";

/**
 * NIF, NIE y CIF españoles: se comprueba la letra o el dígito de control, que es lo que
 * delata casi todas las erratas al teclear. No prueba que la empresa exista ni que el número
 * sea suyo: eso solo lo sabe Hacienda, y de esos datos responde el hotel, que es quien factura.
 */

const NIF_LETTERS = "TRWAGMYFPDXBNJZSQVHLCKE";
const CIF_LETTERS = "JABCDEFGHI";

/** «b-1234567 4» → «B12345674»: como lo escribe cada uno, sin espacios, puntos ni guiones. */
export const normalizeTaxId = (value: string) => value.replace(/[\s.\-/]/g, "").toUpperCase();

const validNif = (value: string) => {
  const match = /^(\d{8})([A-Z])$/.exec(value);
  return Boolean(match && NIF_LETTERS[Number(match[1]) % 23] === match[2]);
};

const validNie = (value: string) => {
  const match = /^([XYZ])(\d{7})([A-Z])$/.exec(value);
  if (!match) return false;
  const number = Number(`${"XYZ".indexOf(match[1] ?? "")}${match[2]}`);
  return NIF_LETTERS[number % 23] === match[3];
};

/**
 * CIF: letra de tipo de sociedad, 7 cifras y el control. Las cifras en posición par se suman;
 * las impares se doblan y se suman sus dígitos. El control es lo que falta hasta la decena.
 * Unas sociedades lo llevan en letra (P, Q, R, S, N, W, y K, L, M, que son NIF especiales),
 * otras en número (A, B, E, H), y el resto de cualquiera de las dos formas.
 */
const validCif = (value: string) => {
  const match = /^([ABCDEFGHJKLMNPQRSUVW])(\d{7})([0-9A-J])$/.exec(value);
  if (!match) return false;
  const [, kind = "", digits = "", control = ""] = match;
  let sum = 0;
  for (let index = 0; index < 7; index++) {
    const digit = Number(digits[index]);
    if (index % 2 === 0) {
      const doubled = digit * 2;
      sum += Math.floor(doubled / 10) + (doubled % 10);
    } else sum += digit;
  }
  const expected = (10 - (sum % 10)) % 10;
  const asLetter = CIF_LETTERS[expected];
  if ("PQRSNWKLM".includes(kind)) return control === asLetter;
  if ("ABEH".includes(kind)) return control === String(expected);
  return control === String(expected) || control === asLetter;
};

/** ¿Cuadra la letra o el dígito de control? Admite el prefijo «ES» del NIF-IVA. */
export const isValidSpanishTaxId = (value: string) => {
  const clean = normalizeTaxId(value).replace(/^ES(?=[A-Z0-9]{9}$)/, "");
  return validNif(clean) || validNie(clean) || validCif(clean);
};

/** El NIF/CIF/NIE del hotel, ya sin espacios ni guiones y con la letra de control comprobada. */
export const taxIdSchema = z
  .string()
  .trim()
  .min(5)
  .max(20)
  .overwrite(normalizeTaxId)
  .refine(isValidSpanishTaxId, { params: { code: "taxIdInvalid" } });
