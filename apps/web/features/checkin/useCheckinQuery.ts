import { type OnlineCheckinInput, publicCheckinSchema } from "@hostaria/shared";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { defineQuery, useApiQuery } from "@/lib/query";

/** Capa 1 · el check-in online del huésped: sin sesión, solo con el secreto del enlace. */
const checkinQuery = defineQuery({
  key: (token: string) => ["public-checkin", token] as const,
  fetch: (token) =>
    api("/public/checkin/open", {
      method: "POST",
      body: { token },
      schema: publicCheckinSchema,
    }),
});

export const usePublicCheckinQuery = (token: string) =>
  useApiQuery(checkinQuery, token, { enabled: token !== "" });

export const useSendCheckin = () =>
  useMutation({
    mutationFn: (input: OnlineCheckinInput) =>
      api("/public/checkin", { method: "POST", body: input }),
  });
