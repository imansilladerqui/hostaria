import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "./api";
import type { Translate } from "./i18n";
import { type QueryOptions, useApiQuery } from "./query";
import type { Scope } from "./queryPolicy";
import { useTranslation } from "./useTranslation";

/**
 * Capa 1 genérica para los catálogos del hotel (tipos, habitaciones, políticas, planes):
 * listar, crear, modificar y borrar contra `/api/<path>`.
 *
 * Un catálogo es una definición (datos), y los hooks son funciones normales del módulo que la
 * reciben: así React ve siempre los mismos hooks (una fábrica de hooks crearía uno nuevo en
 * cada llamada). Cada acción trae su mensaje de éxito con lo que devolvió el backend; los
 * errores los pinta el MutationCache global.
 */
type Catalog<T extends { id: string }> = {
  /** Ámbito de caché y ruta de la API a la vez: `room-types` → `/api/room-types`. */
  key: Scope;
  schema: z.ZodType<T>;
  /** Los avisos de éxito, en el idioma de la persona: reciben `t`. */
  messages: {
    created: (item: T, t: Translate) => string;
    updated: (item: T, t: Translate) => string;
    removed: (t: Translate) => string;
  };
  /** Otras cachés que cambian al tocar este catálogo (p. ej. el planning). */
  alsoInvalidate?: Scope[];
};

export const defineCatalog = <T extends { id: string }>(catalog: Catalog<T>) => catalog;

/** Solo necesita las claves de caché, no el tipo de los elementos. */
const useInvalidate = (catalog: Pick<Catalog<never>, "key" | "alsoInvalidate">) => {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [catalog.key, ...(catalog.alsoInvalidate ?? [])].map((key) =>
        client.invalidateQueries({ queryKey: [key] }),
      ),
    );
};

export const useCatalogList = <T extends { id: string }, S = T[]>(
  catalog: Catalog<T>,
  options: QueryOptions<T[], S> = {},
) =>
  useApiQuery(
    {
      key: () => [catalog.key],
      fetch: () => api(`/${catalog.key}`, { schema: z.array(catalog.schema) }),
    },
    undefined,
    options,
  );

export const useCatalogCreate = <T extends { id: string }>(catalog: Catalog<T>) => {
  const invalidate = useInvalidate(catalog);
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "catalog_changed",
      success: (data) => catalog.messages.created(catalog.schema.parse(data), t),
    },
    mutationFn: (input: unknown) =>
      api(`/${catalog.key}`, { method: "POST", body: input, schema: catalog.schema }),
    onSettled: invalidate,
  });
};

export const useCatalogUpdate = <T extends { id: string }>(catalog: Catalog<T>) => {
  const invalidate = useInvalidate(catalog);
  const { t } = useTranslation();
  return useMutation({
    meta: {
      action: "catalog_changed",
      success: (data) => catalog.messages.updated(catalog.schema.parse(data), t),
    },
    mutationFn: ({ id, input }: { id: string; input: unknown }) =>
      api(`/${catalog.key}/${id}`, { method: "PATCH", body: input, schema: catalog.schema }),
    onSettled: invalidate,
  });
};

export const useCatalogRemove = <T extends { id: string }>(catalog: Catalog<T>) => {
  const invalidate = useInvalidate(catalog);
  const { t } = useTranslation();
  return useMutation({
    meta: { action: "catalog_changed", success: () => catalog.messages.removed(t) },
    mutationFn: (id: string) => api(`/${catalog.key}/${id}`, { method: "DELETE" }),
    onSettled: invalidate,
  });
};
