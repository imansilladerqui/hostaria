import {
  type BulkRatesInput,
  cancellationPolicySchema,
  type DailyRate,
  dailyRateSchema,
  ratePlanSchema,
} from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import type { DateRange } from "@/features/planning/usePlanningQuery";
import { api } from "@/lib/api";
import { defineCatalog } from "@/lib/crud";
import { defineQuery, type QueryOptions, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";
import type { NightRun } from "./ratesForms";

/** Capa 1 · lo que se vende y a qué precio. */

export const policiesCrud = defineCatalog({
  key: "cancellation-policies",
  schema: cancellationPolicySchema,
  messages: {
    created: (policy, t) => t("rates.policy.created", { name: policy.name }),
    updated: (policy, t) => t("rates.policy.updated", { name: policy.name }),
    removed: (t) => t("rates.policy.removed"),
  },
});

export const plansCrud = defineCatalog({
  key: "rate-plans",
  schema: ratePlanSchema,
  messages: {
    created: (plan, t) => t("rates.plan.created", { code: plan.code }),
    updated: (plan, t) =>
      t(plan.active ? "rates.plan.updated" : "rates.plan.updatedInactive", { code: plan.code }),
    removed: (t) => t("rates.plan.removed"),
  },
});

const dailyRatesQuery = defineQuery({
  key: ({ from, to }: DateRange) => ["rates", from, to],
  fetch: ({ from, to }) =>
    api(`/rates?from=${from}&to=${to}`, { schema: z.array(dailyRateSchema) }),
  // Al cambiar de quincena se sigue viendo la anterior hasta que llega la nueva.
  keepPrevious: true,
});

export const useDailyRatesQuery = <T = DailyRate[]>(
  from: string,
  to: string,
  options?: QueryOptions<DailyRate[], T>,
) => useApiQuery(dailyRatesQuery, { from, to }, options);

type NightPrices = {
  ratePlanId: string;
  roomTypeId: string;
  runs: NightRun[];
  amountCents: number;
};

/**
 * Precio para noches sueltas de un tipo: un cambio por cada tramo seguido. Es una sola acción
 * para quien la pide, con un solo aviso al terminar.
 */
export const useNightPrices = () => {
  const client = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "rates_saved",
      success: (data) => t("rates.nightsSaved", { count: (data as { updated: number }).updated }),
    },
    mutationFn: async ({ ratePlanId, roomTypeId, runs, amountCents }: NightPrices) => {
      let updated = 0;
      for (const run of runs) {
        const result = await api("/rates", {
          method: "PUT",
          body: {
            ratePlanId,
            roomTypeIds: [roomTypeId],
            from: run.from,
            to: run.to,
            weekdays: [],
            amountCents,
            minStay: run.minStay,
          } satisfies BulkRatesInput,
          schema: z.object({ updated: z.number().int() }),
        });
        updated += result.updated;
      }
      return { updated };
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["rates"] }),
  });
};

export const useBulkRates = () => {
  const client = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "rates_saved",
      success: (data) => t("rates.bulkSaved", { count: (data as { updated: number }).updated }),
    },
    mutationFn: (input: BulkRatesInput) =>
      api("/rates", {
        method: "PUT",
        body: input,
        schema: z.object({ updated: z.number().int() }),
      }),
    // Todas las consultas de precios (calendario y presupuesto de Nueva reserva) quedan viejas.
    onSettled: () => client.invalidateQueries({ queryKey: ["rates"] }),
  });
};
