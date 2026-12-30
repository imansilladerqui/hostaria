import { type BulkRatesInput, reservationDetailSchema } from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "@/lib/api";
import type { PriceBatch } from "./proposals";

/**
 * Capa 1 · aplicar una propuesta. Usa las MISMAS rutas que una persona (mover una reserva,
 * cambiar precios): la API comprueba permisos y reglas igual, venga de quien venga.
 * Cada propuesta es una sola acción para quien la acepta, con un solo aviso al terminar.
 */

type Done = { message: string };

const useAfterProposal = () => {
  const client = useQueryClient();
  return () =>
    Promise.all(
      ["planning", "reservations", "rates", "my-hotels"].map((scope) =>
        client.invalidateQueries({ queryKey: [scope] }),
      ),
    );
};

type RoomChange = { reservationId: string; roomId: string | null };

export const useApplyRooms = () => {
  const after = useAfterProposal();
  return useMutation({
    meta: { action: "proposal_applied", success: (data) => (data as Done).message },
    mutationFn: async ({ changes, message }: { changes: RoomChange[]; message: string }) => {
      for (const change of changes)
        await api(`/reservations/${change.reservationId}/move`, {
          method: "POST",
          body: { roomId: change.roomId },
          schema: reservationDetailSchema,
        });
      return { message } satisfies Done;
    },
    onSettled: after,
  });
};

export const useApplyPrices = () => {
  const after = useAfterProposal();
  return useMutation({
    meta: { action: "proposal_applied", success: (data) => (data as Done).message },
    mutationFn: async ({ batches, message }: { batches: PriceBatch[]; message: string }) => {
      for (const batch of batches)
        for (const run of batch.runs)
          await api("/rates", {
            method: "PUT",
            body: {
              ratePlanId: batch.ratePlanId,
              roomTypeIds: [batch.roomTypeId],
              from: run.from,
              to: run.to,
              weekdays: [],
              amountCents: batch.amountCents,
              minStay: run.minStay,
            } satisfies BulkRatesInput,
            schema: z.object({ updated: z.number().int() }),
          });
      return { message } satisfies Done;
    },
    onSettled: after,
  });
};
