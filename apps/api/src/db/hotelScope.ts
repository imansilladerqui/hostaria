import { AsyncLocalStorage } from "node:async_hooks";
import { sql } from "drizzle-orm";
import type { Database } from "./client.js";

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** El rol sin privilegios de la app: las políticas RLS se aplican a él (migración 0005). */
export const APP_ROLE = "hostaria_app";

/**
 * La transacción de la petición en curso. AsyncLocalStorage la sigue a través de cada `await`,
 * así cualquier servicio la encuentra sin recibirla por parámetro.
 */
const store = new AsyncLocalStorage<{ tx: Transaction; afterCommit: (() => void)[] }>();

/**
 * Ejecuta `fn` dentro de una transacción «como un hotel»: rol sin privilegios + app.hotel_id.
 * Desde dentro, Postgres solo deja ver y escribir filas de ese hotel, filtre el código o no.
 * `SET LOCAL` y `set_config(..., true)` mueren con la transacción: nada queda en la conexión.
 */
export const withHotel = async <T>(
  root: Database,
  hotelId: string,
  fn: (tx: Transaction) => Promise<T>,
) => {
  const afterCommit: (() => void)[] = [];
  const result = await root.transaction(async (tx) => {
    await tx.execute(sql.raw(`set local role ${APP_ROLE}`));
    await tx.execute(sql`select set_config('app.hotel_id', ${hotelId}, true)`);
    return store.run({ tx, afterCommit }, () => fn(tx));
  });
  // Aquí la transacción ya está confirmada (si hubiera fallado, no llegaríamos).
  for (const callback of afterCommit) callback();
  return result;
};

/**
 * Trabajo que sigue después de contestar la petición (una revisión de la IA): fuera de su
 * transacción, que ya estará cerrada. Dentro, cada paso con la base abre la suya con `withHotel`.
 */
export const outsideRequest = <T>(fn: () => T) => store.exit(fn);

/**
 * Lo que solo debe pasar si los datos quedan guardados: encolar un trabajo, avisar a otro
 * sistema. Si se hiciera dentro de la transacción, el worker podría buscar una fila que aún
 * no existe para nadie (o que nunca existirá, si la transacción se deshace).
 * Fuera de una transacción de hotel, se ejecuta en el momento.
 */
export const afterCommit = (callback: () => void) => {
  const current = store.getStore();
  if (current) current.afterCommit.push(callback);
  else callback();
};

/**
 * La base que reciben los servicios con `@Inject(DB)`. Dentro de una petición con sesión es la
 * transacción de su hotel; fuera (login, validar la sesión, el seed) es la conexión normal.
 * Un `this.db.transaction(...)` dentro de la petición se convierte en un SAVEPOINT.
 */
export const scopedDatabase = (root: Database): Database =>
  new Proxy(root, {
    get(target, property) {
      const source = store.getStore()?.tx ?? target;
      const value = Reflect.get(source, property, source);
      return typeof value === "function" ? value.bind(source) : value;
    },
  });
