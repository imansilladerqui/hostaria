import { type RecordsInput, recordsSchema } from "../hotels/index.js";
import type { Kind, Mapping } from "./mapping.js";

type Values = Record<string, string>;

/** "1.234,50 €" and "1,234.50" are the same money: the last mark is the decimal one. */
const amount = (value: string) => {
  const digits = value.replace(/[^\d.,-]/g, "");
  if (!digits) return null;
  const decimal = /[.,](\d{1,2})$/.exec(digits);
  const whole = (decimal ? digits.slice(0, decimal.index) : digits).replace(/[.,]/g, "");
  return Number(decimal ? `${whole}.${decimal[1]}` : whole);
};

const SLASHED = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;

/** Day first, as in Spain, unless some date of the file can only be month first. */
const dates = (values: string[]) => {
  const monthFirst = values.some((value) => Number(SLASHED.exec(value)?.[2] ?? 0) > 12);
  return (value: string) => {
    const parts = SLASHED.exec(value);
    if (!parts) return value;
    const [, first = "", second = "", year] = parts;
    const [day, month] = monthFirst ? [second, first] : [first, second];
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  };
};

const guestOf = (row: Values) => ({
  name: row.name,
  email: row.email || null,
  phone: row.phone || null,
  country: row.country || null,
  document: row.document || null,
});

/** The file's rows as records to add, and what is wrong with the ones that cannot be. */
export const toRecords = (
  kind: Kind,
  mapping: Mapping,
  columns: string[],
  rows: string[][],
  today: string,
) => {
  const values: Values[] = rows.map((row) =>
    Object.fromEntries(
      Object.entries(mapping).map(([field, column]) => [field, row[columns.indexOf(column)] ?? ""]),
    ),
  );
  const date = dates(values.flatMap((row) => [row.checkIn ?? "", row.checkOut ?? ""]));

  const one = (row: Values) => {
    if (kind === "guests") return { guests: [guestOf(row)] };
    if (kind === "rooms") {
      return {
        categories: [{ name: row.category }],
        rooms: [
          {
            number: row.number,
            category: row.category,
            price: amount(row.price ?? ""),
            floor: row.floor ? Number(row.floor) : null,
          },
        ],
      };
    }
    const checkOut = date(row.checkOut ?? "");
    return {
      bookings: [
        {
          guest: guestOf(row),
          room: row.room,
          checkIn: date(row.checkIn ?? ""),
          checkOut,
          price: amount(row.price ?? ""),
          // A stay that ended before today already happened.
          status: checkOut < today ? "checked_out" : "confirmed",
        },
      ],
    };
  };

  const input: RecordsInput = { categories: [], rooms: [], guests: [], bookings: [] };
  const problems: string[] = [];
  const categories = new Set<string>();
  values.forEach((row, index) => {
    const parsed = recordsSchema.safeParse(one(row));
    if (!parsed.success) {
      const wrong = parsed.error.issues.map(
        (issue) => `${String(issue.path.at(-1))}: ${issue.message}`,
      );
      // The header is line 1.
      problems.push(`Line ${index + 2}. ${[...new Set(wrong)].join("; ")}`);
      return;
    }
    for (const category of parsed.data.categories) {
      if (categories.has(category.name.toLowerCase())) continue;
      categories.add(category.name.toLowerCase());
      input.categories.push(category);
    }
    input.rooms.push(...parsed.data.rooms);
    input.guests.push(...parsed.data.guests);
    input.bookings.push(...parsed.data.bookings);
  });
  return { input, problems };
};
