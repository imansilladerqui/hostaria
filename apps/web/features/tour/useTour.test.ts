import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { TourStep } from "./tourSteps";
import { type TourStorage, useTour } from "./useTour";

const STEPS: TourStep[] = [
  { title: "tour.overview.0.title", description: "tour.overview.0.description" },
  { target: "x", title: "tour.overview.1.title", description: "tour.overview.1.description" },
  { target: "y", title: "tour.overview.2.title", description: "tour.overview.2.description" },
];

const memory = (): TourStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
};

const setup = (
  overrides: {
    userId?: string | null;
    ready?: boolean;
    storage?: TourStorage;
    session?: TourStorage;
  } = {},
) => {
  const storage = overrides.storage ?? memory();
  const session = overrides.session ?? memory();
  const hook = renderHook(
    (props: { ready: boolean }) =>
      useTour({
        id: "planning",
        steps: STEPS,
        userId: overrides.userId === undefined ? "u1" : overrides.userId,
        ready: props.ready,
        storage,
        session,
      }),
    { initialProps: { ready: overrides.ready ?? true } },
  );
  return { ...hook, storage, session };
};

describe("useTour", () => {
  it("se abre solo la primera vez que entra el usuario", () => {
    const { result } = setup();
    expect(result.current.open).toBe(true);
    expect(result.current.step?.title).toBe("tour.overview.0.title");
  });

  it("espera a que la pantalla esté lista y a saber quién es", () => {
    expect(setup({ ready: false }).result.current.open).toBe(false);
    expect(setup({ userId: null }).result.current.open).toBe(false);
  });

  it("avanza, retrocede y termina en el último paso", () => {
    const { result } = setup();
    act(() => result.current.next());
    act(() => result.current.next());
    expect(result.current).toMatchObject({ index: 2, isLast: true });
    act(() => result.current.previous());
    expect(result.current.index).toBe(1);
    act(() => result.current.next());
    act(() => result.current.next());
    expect(result.current.open).toBe(false);
  });

  it("«No volver a mostrar» se recuerda y ya no se abre al entrar", () => {
    const storage = memory();
    const first = setup({ storage });
    act(() => first.result.current.setDontShowAgain(true));
    act(() => first.result.current.close());
    expect(storage.data.get("hostaria.tour.planning.u1.hidden")).toBe("1");

    // Nueva sesión del navegador, mismo usuario: no aparece.
    expect(setup({ storage }).result.current.open).toBe(false);
  });

  it("sin marcar la casilla vuelve a aparecer en la próxima sesión, pero no dos veces en la misma", () => {
    const storage = memory();
    const session = memory();
    const first = setup({ storage, session });
    act(() => first.result.current.close());
    expect(setup({ storage, session }).result.current.open).toBe(false);
    expect(setup({ storage }).result.current.open).toBe(true);
  });

  it("cada usuario decide por sí mismo en un ordenador compartido", () => {
    const storage = memory();
    const ana = setup({ storage, userId: "ana" });
    act(() => ana.result.current.setDontShowAgain(true));
    act(() => ana.result.current.close());
    expect(setup({ storage, userId: "luis" }).result.current.open).toBe(true);
  });

  it("si el usuario lo ocultó, no hay forma de que vuelva a abrirse solo", () => {
    const storage = memory();
    storage.setItem("hostaria.tour.planning.u1.hidden", "1");
    const { result } = setup({ storage });
    expect(result.current).toMatchObject({ open: false, dontShowAgain: true });
    expect(result.current).not.toHaveProperty("start");
  });
});
