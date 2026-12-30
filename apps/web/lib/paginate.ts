/**
 * Una página de una lista ya cargada. La página se ajusta si la lista encoge (borras la última
 * habitación de la última página): nunca se queda en una página vacía. `size` 0 = todas.
 */
export const paginate = <T>(items: readonly T[], page: number, pageSize: number) => {
  const size = pageSize > 0 ? pageSize : Math.max(1, items.length);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * size;
  return {
    items: items.slice(start, start + size),
    page: current,
    pages,
    from: items.length === 0 ? 0 : start + 1,
    to: Math.min(start + size, items.length),
    total: items.length,
  };
};
