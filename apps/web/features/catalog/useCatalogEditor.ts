import type { UseMutationResult } from "@tanstack/react-query";
import { useState } from "react";
import type { FieldErrors, Parsed } from "@/lib/form";

type Mutation<V> = UseMutationResult<unknown, Error, V, unknown>;

/**
 * Capa 2 · la lógica que comparten todos los catálogos del hotel (tipos, habitaciones,
 * políticas, planes): abrir el formulario vacío o con un elemento, validar con el esquema
 * compartido, crear o modificar, y borrar con confirmación.
 *
 * Los errores de validación se enseñan después del primer intento de guardar (antes no:
 * un formulario que grita mientras escribes es hostil). Los errores del backend los pinta
 * el aviso global; el formulario sigue abierto para corregir.
 */
export const useCatalogEditor = <T extends { id: string }, V, K extends string, I>({
  create,
  update,
  remove,
  toValues,
  parse,
}: {
  create: Mutation<unknown>;
  update: Mutation<{ id: string; input: unknown }>;
  remove: Mutation<string>;
  /** Valores del formulario: vacíos (null) o los del elemento a editar. */
  toValues: (item: T | null) => V;
  parse: (values: V) => Parsed<I, K>;
}) => {
  const [editing, setEditing] = useState<{ item: T | null; values: V } | null>(null);
  const [tried, setTried] = useState(false);
  const [removing, setRemoving] = useState<T | null>(null);

  const parsed = editing ? parse(editing.values) : null;
  const errors: FieldErrors<K> = tried && parsed && !parsed.ok ? parsed.errors : {};

  const open = (item: T | null = null) => {
    setTried(false);
    setEditing({ item, values: toValues(item) });
  };
  const close = () => setEditing(null);

  return {
    open,
    close,
    isOpen: editing !== null,
    isNew: editing?.item === null,
    item: editing?.item ?? null,
    values: editing?.values ?? null,
    errors,
    set: <F extends keyof V>(field: F, value: V[F]) =>
      setEditing(
        (current) => current && { ...current, values: { ...current.values, [field]: value } },
      ),
    submitting: create.isPending || update.isPending,

    /** Devuelve false si el formulario no es válido, para llevar el foco al primer error. */
    submit: () => {
      setTried(true);
      if (!editing || !parsed?.ok) return false;
      const done = { onSuccess: close };
      if (editing.item) update.mutate({ id: editing.item.id, input: parsed.data }, done);
      else create.mutate(parsed.data, done);
      return true;
    },

    removing,
    askRemove: setRemoving,
    cancelRemove: () => setRemoving(null),
    confirmRemove: () => {
      if (removing) remove.mutate(removing.id, { onSettled: () => setRemoving(null) });
    },
    removePending: remove.isPending,
  };
};
