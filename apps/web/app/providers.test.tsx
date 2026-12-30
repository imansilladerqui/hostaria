import { useMutation } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { Providers } from "./providers";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() }, Toaster: () => null }));

/** El snackbar es global: cualquier acción, de cualquier pantalla, se confirma sin código extra. */
const EsProviders = ({ children }: { children: ReactNode }) => (
  <Providers locale="es" messages={{}}>
    {children}
  </Providers>
);

describe("snackbar de las acciones", () => {
  beforeEach(() => vi.mocked(toast.success).mockClear());

  it("verde con lo que devolvió el backend", async () => {
    const { result } = renderHook(
      () =>
        useMutation({
          meta: {
            action: "reservation_updated",
            success: (data) => `${(data as { code: string }).code} guardada`,
          },
          mutationFn: async () => ({ code: "R-0142" }),
        }),
      { wrapper: EsProviders },
    );
    act(() => result.current.mutate());
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("R-0142 guardada"));
  });

  it("rojo con el motivo del backend", async () => {
    const { result } = renderHook(
      () =>
        useMutation({
          meta: { action: "reservation_updated", success: () => "ok" },
          mutationFn: async () => {
            throw new ApiError(409, {
              message: "Esa habitación ya está ocupada en alguna de esas noches",
            });
          },
        }),
      { wrapper: EsProviders },
    );
    act(() => result.current.mutate());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Esa habitación ya está ocupada en alguna de esas noches",
      ),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });
});
