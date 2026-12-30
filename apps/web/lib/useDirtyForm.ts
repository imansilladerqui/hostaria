import { type FormEvent, useCallback, useRef, useState } from "react";

const snapshot = (form: HTMLFormElement) =>
  JSON.stringify([...new FormData(form).entries()].map(([key, value]) => [key, String(value)]));

/**
 * ¿Ha cambiado algo respecto a lo guardado? Guardar se desactiva mientras el formulario siga
 * igual que al abrirse (o que tras el último guardado). Se engancha con `form` en el <form>:
 * toma la foto al montarse y compara en cada cambio.
 */
export const useDirtyForm = () => {
  const saved = useRef<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const ref = useCallback((form: HTMLFormElement | null) => {
    if (form) saved.current = snapshot(form);
  }, []);
  const onInput = (event: FormEvent<HTMLFormElement>) =>
    setDirty(snapshot(event.currentTarget) !== saved.current);
  /** Tras guardar (o vaciar): lo que hay ahora pasa a ser «lo guardado». */
  const sync = (form: HTMLFormElement) => {
    saved.current = snapshot(form);
    setDirty(false);
  };
  return { form: { ref, onInput, onChange: onInput }, dirty, sync };
};
