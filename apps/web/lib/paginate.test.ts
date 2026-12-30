import { describe, expect, it } from "vitest";
import { paginate } from "./paginate";

const fifty = Array.from({ length: 50 }, (_, index) => index + 1);

describe("paginar una lista", () => {
  it("corta de 20 en 20 y dice qué se ve", () => {
    expect(paginate(fifty, 3, 20)).toMatchObject({
      page: 3,
      pages: 3,
      from: 41,
      to: 50,
      total: 50,
    });
    expect(paginate(fifty, 1, 20).items).toHaveLength(20);
  });

  it("si la lista encoge, se queda en la última página que existe", () => {
    expect(paginate(fifty.slice(0, 39), 3, 20)).toMatchObject({ page: 2, from: 21, to: 39 });
    expect(paginate([], 2, 20)).toMatchObject({ page: 1, pages: 1, from: 0, to: 0 });
  });

  it("con tamaño 0 enseña todas en una sola página", () => {
    const page = paginate([1, 2, 3], 2, 0);
    expect(page).toMatchObject({ items: [1, 2, 3], page: 1, pages: 1, from: 1, to: 3 });
  });
});
