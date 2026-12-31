/**
 * Per-key counter within a time window: "how many times in the last hour". Used by the throttles
 * (login, app registration). Each key expires when its window ends, and above `SWEEP_ABOVE` keys
 * the expired ones are swept, so memory does not grow forever.
 *
 * In memory: valid while the API is a single process. With several instances, swap it for a Redis
 * version with the same interface.
 */
const SWEEP_ABOVE = 10_000;

type Entry = { count: number; resetAt: number };

export class WindowCounter {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Current count for this key (0 if none or expired). */
  count(key: string) {
    return this.live(key)?.count ?? 0;
  }

  /** Milliseconds left in this key's window (0 if none). */
  remainingMs(key: string) {
    const entry = this.live(key);
    return entry ? entry.resetAt - this.now() : 0;
  }

  /** Adds one; the window starts with the first. Returns the new count. */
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
