import { NextRequest } from "next/server";
import { expect, test } from "vitest";
import { proxy } from "./proxy";

const visit = (path: string) =>
  proxy(new NextRequest(`https://hostar.test${path}`)).headers.get("location");

test("el panel sin sesión sigue mandando al login", () => {
  expect(visit("/resumen")).toBe("https://hostar.test/login");
});
