import { AsyncLocalStorage } from "node:async_hooks";

/** Los tokens de una llamada, como los cuenta Anthropic. */
export type TokenUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

/**
 * Lo que cobra Anthropic por Claude Haiku 5.5, en dólares por millón de tokens (que es lo mismo
 * que millonésimas de dólar por token). Con más de 100.000 tokens de entrada, todo sube.
 * https://platform.claude.com/docs/en/models/haiku-5-5/overview
 */
const PRICES = {
  short: { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  long: { input: 0.5, output: 2.5, cacheWrite: 0.625, cacheRead: 0.05 },
};
const LONG_PROMPT_TOKENS = 100_000;

/** El coste de una llamada en millonésimas de dólar. */
export const costMicros = (usage: TokenUsage) => {
  const written = usage.cache_creation_input_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  const prompt = usage.input_tokens + written + read;
  const price = prompt > LONG_PROMPT_TOKENS ? PRICES.long : PRICES.short;
  return Math.ceil(
    usage.input_tokens * price.input +
      written * price.cacheWrite +
      read * price.cacheRead +
      usage.output_tokens * price.output,
  );
};

/**
 * El contador de la tarea en curso. Una pregunta son varias llamadas al modelo, y el cliente es
 * el mismo para todos los hoteles: AsyncLocalStorage suma cada llamada a la tarea que la hizo.
 */
const store = new AsyncLocalStorage<{ micros: number }>();

export const metered = async <T>(tally: { micros: number }, task: () => Promise<T>) =>
  store.run(tally, task);

export const recordUsage = (usage: TokenUsage) => {
  const tally = store.getStore();
  if (tally) tally.micros += costMicros(usage);
};
