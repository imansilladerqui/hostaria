import { keepPreviousData, type UseQueryResult, useQuery } from "@tanstack/react-query";
import type { ScopedKey } from "./queryPolicy";

/**
 * Capa 1 · el middleware de todas las consultas. Cada hook de query (`usePlanningQuery`,
 * `useMeQuery`…) conserva su firma de siempre y, por dentro, llama a `useApiQuery` con:
 *
 * 1. Su **definición**: contenido estático del módulo (clave, petición y comportamiento).
 * 2. Sus **params**: lo que identifica el dato (fechas, id), armados con sus argumentos.
 * 3. Las **options** de quien llama. Si no llegan, se ponen los básicos:
 *    - `enabled`: `true`;
 *    - `select`: el dato entero.
 *
 * La caché (`staleTime`, `gcTime`) no viaja en ninguna llamada: la pone el QueryClient según el
 * ámbito de la clave (ver `POLICY` en `queryPolicy.ts`).
 *
 * ```ts
 * const planningQuery = defineQuery({
 *   key: ({ from, to }: DateRange) => ["planning", from, to],
 *   fetch: ({ from, to }) => api(`/planning?from=${from}&to=${to}`, { schema: planningSchema }),
 *   keepPrevious: true,
 * });
 *
 * export const usePlanningQuery = <T = Planning>(from: string, to: string, options?: QueryOptions<Planning, T>) =>
 *   useApiQuery(planningQuery, { from, to }, options);
 * ```
 */

export type QueryOptions<TData, TSelected = TData> = {
  /** No pedir hasta que haga falta (un formulario cerrado no pide su catálogo). */
  enabled?: boolean;
  /**
   * Quedarse con una parte del dato. El componente solo se vuelve a pintar si ESA parte cambia.
   * Pásala estable (fuera del componente, o la memoiza el React Compiler).
   */
  select?: (data: TData) => TSelected;
};

/** Sin `select`, el dato tal cual. Una función estable: no rompe la memoización de React Query. */
const whole = <T>(data: T) => data;

/** Lo estático de una consulta: se escribe una vez por módulo, nunca dentro de un componente. */
type QueryDefinition<TParams, TData> = {
  /** La clave de caché. Empieza siempre por un ámbito con regla en `POLICY`. */
  key: (params: TParams) => ScopedKey;
  fetch: (params: TParams) => Promise<TData>;
  /** Mientras los params no estén completos (fechas vacías) no se pide, diga lo que diga `enabled`. */
  ready?: (params: TParams) => boolean;
  /** Al cambiar de params se sigue viendo el dato anterior hasta que llega el nuevo: sin parpadeo. */
  keepPrevious?: boolean;
  /**
   * Volver a pedir cada N ms mientras haga falta (p. ej. hay trabajos en cola). Recibe el dato
   * actual: devolver `false` lo para. Sin esto, la pantalla espera a que vuelvas a ella.
   */
  poll?: (data: TData | undefined) => number | false;
};

/** Solo ayuda a TypeScript a inferir `TParams` y `TData` de la definición. */
export const defineQuery = <TParams = void, TData = unknown>(
  definition: QueryDefinition<TParams, TData>,
) => definition;

/** El middleware: definición + params + options, con los básicos si faltan. */
export const useApiQuery = <TParams, TData, TSelected = TData>(
  definition: QueryDefinition<TParams, TData>,
  params: TParams,
  options: QueryOptions<TData, TSelected> = {},
): UseQueryResult<TSelected> =>
  useQuery({
    queryKey: definition.key(params),
    queryFn: () => definition.fetch(params),
    enabled: (options.enabled ?? true) && (definition.ready?.(params) ?? true),
    select: (options.select ?? whole) as (data: TData) => TSelected,
    placeholderData: definition.keepPrevious ? keepPreviousData : undefined,
    refetchInterval: definition.poll
      ? (query) => definition.poll?.(query.state.data) ?? false
      : false,
  });
