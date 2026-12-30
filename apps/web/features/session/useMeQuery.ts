import { type Me, meSchema } from "@hostaria/shared";
import { api } from "@/lib/api";
import { defineQuery, type QueryOptions, useApiQuery } from "@/lib/query";

/** Capa 1 · solo la llamada: quién soy, en qué hotel y con qué rol. */
const meQuery = defineQuery({
  key: () => ["me"],
  fetch: () => api("/auth/me", { schema: meSchema }),
});

export const useMeQuery = <T = Me>(options?: QueryOptions<Me, T>) =>
  useApiQuery(meQuery, undefined, options);
