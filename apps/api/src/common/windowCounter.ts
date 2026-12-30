/**
 * Contador por llave dentro de una ventana de tiempo: «cuántas veces en la última hora».
 * Lo usan los frenos (login, solicitudes de alta). Cada llave caduca
 * sola al acabar su ventana, y por encima de `SWEEP_ABOVE` llaves se barren las caducadas: la
 * memoria no crece sin fin aunque lleguen miles de IPs.
 *
 * En memoria: vale mientras la API sea un solo proceso. Con varias instancias, se cambia esta
 * pieza por una en Redis con la misma interfaz, y los frenos no cambian.
 */
const SWEEP_ABOVE = 10_000;

type Entry = { count: number; resetAt: number };

export class WindowCounter {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Cuántas veces cuenta esta llave en su ventana (0 si no hay o ya caducó). */
  count(key: string) {
    return this.live(key)?.count ?? 0;
  }

  /** Milisegundos que le quedan a la ventana de esta llave (0 si no hay). */
  remainingMs(key: string) {
    const entry = this.live(key);
    return entry ? entry.resetAt - this.now() : 0;
  }

  /** Suma una; la ventana empieza con la primera. Devuelve la cuenta nueva. */
  increment(key: string) {
    this.sweep();
    const entry = this.live(key);
    const next = {
      count: (entry?.count ?? 0) + 1,
      resetAt: entry?.resetAt ?? this.now() + this.windowMs,
    };
    this.entries.set(key, next);
    return next.count;
  }

  reset(key: string) {
    this.entries.delete(key);
  }

  get size() {
    return this.entries.size;
  }

  private live(key: string) {
    const entry = this.entries.get(key);
    if (entry && entry.resetAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }

  private sweep() {
    if (this.entries.size < SWEEP_ABOVE) return;
    for (const key of [...this.entries.keys()]) this.live(key);
  }
}
