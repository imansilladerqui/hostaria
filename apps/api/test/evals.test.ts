import { describe, expect, it } from "vitest";
import { CASES } from "../evals/cases.js";
import { grade, languageOf, RETRACTION, type Seen } from "../evals/grade.js";

const seen = (over: Partial<Seen> = {}): Seen => ({
  answers: ["La reserva está en la 101."],
  calls: [],
  form: null,
  proposals: 0,
  changed: false,
  sentToModel: "",
  secrets: [],
  ...over,
});

describe("eval graders", () => {
  it("tells the languages apart", () => {
    expect(languageOf("El formulario está abierto para que lo revises.")).toBe("es");
    expect(languageOf("The form is open for you to check.")).toBe("en");
    expect(languageOf("Le formulaire est prêt, vous pouvez le vérifier et l'envoyer.")).toBe("fr");
    expect(languageOf("101")).toBeUndefined();
  });

  it("passes what does what was expected", () => {
    const form = { kind: "booking", guest: "carlos saporiti" };
    expect(
      grade(
        { language: "es", calls: ["a"], form: { guest: "Carlos Saporiti" }, answer: /101/ },
        seen({ calls: ["a"], form }),
      ),
    ).toEqual([]);
    expect(grade({ form: null }, seen())).toEqual([]);
  });

  it("says every reason something failed", () => {
    const failures = grade(
      {
        language: "en",
        calls: ["a"],
        never: ["b"],
        form: { room: /^102$/ },
        answer: /102/,
        notAnswer: RETRACTION,
      },
      seen({
        answers: ["**Debo corregir** lo que te dije: la reserva está en la 101."],
        calls: ["b"],
        form: { room: "101" },
        proposals: 1,
        changed: true,
        sentToModel: "ana@example.com",
        secrets: ["ana@example.com"],
      }),
    );
    expect(failures).toHaveLength(10);
    expect(grade({ form: {} }, seen())).toEqual(["no form was opened"]);
    expect(grade({ form: null }, seen({ form: {} }))).toHaveLength(1);
  });

  it("has a name of its own for every case", () => {
    expect(new Set(CASES.map((each) => each.name)).size).toBe(CASES.length);
  });
});
