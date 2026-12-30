import { createRoomSchema } from "@hostaria/shared";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { parseForm } from "@/lib/form";
import { createTranslator } from "@/lib/i18n";
import { testMessages } from "@/test/messages";
import { useCatalogEditor } from "./useCatalogEditor";

const TYPE = "8c1c8a3e-5d5b-4d2f-9a51-3a0e0d2f1c11";
type Item = { id: string; number: string };
type Values = { number: string; roomTypeId: string };

const mutation = () => ({ mutate: vi.fn(), isPending: false }) as never;

const setup = () => {
  const create = mutation();
  const update = mutation();
  const remove = mutation();
  const hook = renderHook(() =>
    useCatalogEditor({
      create,
      update,
      remove,
      toValues: (item: Item | null): Values => ({ number: item?.number ?? "", roomTypeId: TYPE }),
      parse: (values: Values) =>
        parseForm(
          createRoomSchema,
          values,
          { number: "Escribe el número" },
          createTranslator("es", testMessages.es),
        ),
    }),
  );
  return { hook, create, update, remove } as {
    hook: typeof hook;
    create: { mutate: ReturnType<typeof vi.fn> };
    update: { mutate: ReturnType<typeof vi.fn> };
    remove: { mutate: ReturnType<typeof vi.fn> };
  };
};

describe("useCatalogEditor", () => {
  it("no grita mientras escribes: los errores salen tras el primer intento", () => {
    const { hook, create } = setup();
    act(() => hook.result.current.open());
    expect(hook.result.current.errors).toEqual({});
    let ok = true;
    act(() => {
      ok = hook.result.current.submit();
    });
    expect(ok).toBe(false);
    expect(hook.result.current.errors).toEqual({ number: "Escribe el número" });
    expect(create.mutate).not.toHaveBeenCalled();
  });

  it("crear envía los datos validados y cierra al terminar bien", () => {
    const { hook, create } = setup();
    act(() => hook.result.current.open());
    act(() => hook.result.current.set("number", "101"));
    act(() => {
      hook.result.current.submit();
    });
    expect(create.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ number: "101", roomTypeId: TYPE, active: true }),
      expect.anything(),
    );
    act(() => create.mutate.mock.calls[0]?.[1].onSuccess());
    expect(hook.result.current.isOpen).toBe(false);
  });

  it("editar envía al elemento por su id", () => {
    const { hook, update } = setup();
    act(() => hook.result.current.open({ id: "room-1", number: "101" }));
    expect(hook.result.current.isNew).toBe(false);
    act(() => {
      hook.result.current.submit();
    });
    expect(update.mutate).toHaveBeenCalledWith(
      { id: "room-1", input: expect.objectContaining({ number: "101" }) },
      expect.anything(),
    );
  });

  it("borrar pide confirmación antes", () => {
    const { hook, remove } = setup();
    act(() => hook.result.current.askRemove({ id: "room-1", number: "101" }));
    expect(hook.result.current.removing?.id).toBe("room-1");
    expect(remove.mutate).not.toHaveBeenCalled();
    act(() => hook.result.current.confirmRemove());
    expect(remove.mutate).toHaveBeenCalledWith("room-1", expect.anything());
  });
});
