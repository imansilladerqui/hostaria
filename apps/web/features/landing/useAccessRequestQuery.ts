import type { AccessRequestInput } from "@hostaria/shared";
import { useMutation } from "@tanstack/react-query";
import { track } from "@/lib/analytics";
import { api } from "@/lib/api";

/**
 * Capa 1 · «Pide tu alta». Público: sin sesión. La API responde 202 siempre que el formulario
 * sea válido, exista o no ya ese email, así que aquí no hay nada que interpretar.
 */
export const useSendAccessRequest = () =>
  useMutation({
    mutationFn: (input: AccessRequestInput) =>
      api("/access-requests", { method: "POST", body: input }),
    onSuccess: () => track({ event: "action", action: "access_requested" }),
  });
