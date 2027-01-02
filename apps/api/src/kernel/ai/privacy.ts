/**
 * Personal data does not go to the model. Each value is swapped for a label (`[name_1]`,
 * `[email_1]`) before sending, and swapped back in the answer and in what the model looks up.
 * The list lives as long as one question. Brought from the first hostar.ia.
 */
type Kind = "name" | "email" | "phone" | "document" | "account" | "card";

/** Fields that hold a person's data, by their name. */
const FIELDS: Record<string, Kind> = { guest: "name", email: "email", phone: "phone" };

const luhn = (digits: string) => {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return sum % 10 === 0;
};

/** What is recognised by its shape in free text. Order matters: the longest first. */
const PATTERNS: { kind: Kind; pattern: RegExp; valid?: (found: string) => boolean }[] = [
  { kind: "email", pattern: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  { kind: "account", pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g },
  {
    kind: "card",
    pattern: /(?<![\w-])\d(?:[ -]?\d){12,18}(?![\w-])/g,
    valid: (found) => luhn(found.replace(/\D/g, "")),
  },
  // Spanish DNI, NIE and passport.
  {
    kind: "document",
    pattern: /(?<![\w-])(?:\d{8}[ -]?[A-Z]|[XYZ][ -]?\d{7}[ -]?[A-Z]|[A-Z]{3}\d{6})(?![\w-])/gi,
  },
  // Other passports: letters and then digits.
  { kind: "document", pattern: /(?<![\w-])[A-Z]{1,3}\d{6,8}(?![\w-])/g },
  { kind: "phone", pattern: /(?<![\w-])\+\d{1,3}(?:[ .-]?\d){7,12}(?![\w-])/g },
  { kind: "phone", pattern: /(?<![\w-])[6-9]\d{2}(?:[ .-]?\d{3}){2}(?![\w-])/g },
  { kind: "phone", pattern: /(?<![\w-])[6-9]\d{2}(?:[ .-]?\d{2}){3}(?![\w-])/g },
];

const LABEL = /\[?\b(name|email|phone|document|account|card)_(\d+)\b\]?/g;
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class PersonalData {
  private readonly labels = new Map<string, string>();
  private readonly values = new Map<string, string>();
  private readonly counts = new Map<Kind, number>();
  /** Full names: they are hidden wherever they appear. */
  private readonly names = new Set<string>();

  constructor(names: string[] = []) {
    for (const name of names) this.addName(name);
  }

  private addName(name: string) {
    // A single word ("Mar", "Reyes") would hide ordinary words: first and last name only.
    if (/\S\s+\S/.test(name.trim())) this.names.add(name.trim());
  }

  private label(kind: Kind, value: string) {
    const key = `${kind}:${value.toLocaleLowerCase("es")}`;
    const known = this.labels.get(key);
    if (known) return known;
    const next = (this.counts.get(kind) ?? 0) + 1;
    this.counts.set(kind, next);
    const label = `[${kind}_${next}]`;
    this.labels.set(key, label);
    this.values.set(label, value);
    return label;
  }

  hideText(text: string): string {
    let hidden = text;
    for (const { kind, pattern, valid } of PATTERNS) {
      hidden = hidden.replace(pattern, (found) =>
        valid && !valid(found) ? found : this.label(kind, found),
      );
    }
    for (const name of [...this.names].sort((a, b) => b.length - a.length)) {
      const pattern = new RegExp(`(?<![\\p{L}\\d])${escapeRegExp(name)}(?![\\p{L}\\d])`, "giu");
      hidden = hidden.replace(pattern, (found) => this.label("name", found));
    }
    return hidden;
  }

  /** What a tool answers: personal fields whole, other texts by their shape. */
  hide(value: unknown): unknown {
    if (typeof value === "string") return this.hideText(value);
    if (Array.isArray(value)) return value.map((item) => this.hide(item));
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        const kind = Object.hasOwn(FIELDS, key) ? FIELDS[key] : undefined;
        return [
          key,
          kind && typeof item === "string" && item ? this.label(kind, item) : this.hide(item),
        ];
      }),
    );
  }

  showText(text: string): string {
    return text.replace(
      LABEL,
      (found, kind, number) => this.values.get(`[${kind}_${number}]`) ?? found,
    );
  }

  /** The way back, for what the model asks to look up or proposes. */
  show(input: Record<string, unknown>): Record<string, unknown> {
    const back = (value: unknown): unknown => {
      if (typeof value === "string") return this.showText(value);
      if (Array.isArray(value)) return value.map(back);
      if (!value || typeof value !== "object") return value;
      return this.show(value as Record<string, unknown>);
    };
    return Object.fromEntries(Object.entries(input).map(([key, item]) => [key, back(item)]));
  }
}
