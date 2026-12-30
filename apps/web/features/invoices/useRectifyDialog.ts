import { rectifyInvoiceSchema } from "@hostaria/shared";
import { useState } from "react";
import { useRectifyInvoice } from "./useInvoicesQuery";

/**
 * Capa 2 · el diálogo de rectificar, compartido por la pantalla de Facturas y la reserva.
 * Rectificar anula un documento fiscal: se confirma y se dice por qué (el motivo va impreso).
 */
export const useRectifyDialog = () => {
  const rectify = useRectifyInvoice();
  const [target, setTarget] = useState<{ id: string; code: string } | null>(null);
  const [reason, setReason] = useState("");
  const [invalid, setInvalid] = useState(false);
  const close = () => {
    setTarget(null);
    setReason("");
    setInvalid(false);
  };
  return {
    target,
    reason,
    invalid,
    pending: rectify.isPending,
    open: (invoice: { id: string; code: string }) => setTarget(invoice),
    setReason: (value: string) => {
      setReason(value);
      setInvalid(false);
    },
    close,
    confirm: () => {
      if (!target) return;
      const parsed = rectifyInvoiceSchema.safeParse({ reason });
      if (!parsed.success) return setInvalid(true);
      rectify.mutate({ id: target.id, ...parsed.data }, { onSuccess: close });
    },
  };
};

export type RectifyDialogState = ReturnType<typeof useRectifyDialog>;
