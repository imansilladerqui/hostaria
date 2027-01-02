import type { Usage } from "./model.js";

/**
 * USD per million tokens of Claude Haiku 5.5, for prompts up to 100,000 tokens (ours are far
 * smaller). From platform.claude.com/docs/en/about-claude/pricing; change with the model.
 */
const PRICE = {
  inputTokens: 0.1,
  outputTokens: 0.5,
  cacheReadTokens: 0.01,
  cacheWriteTokens: 0.125,
};

export const costUsd = (used: Usage) =>
  (Object.keys(PRICE) as (keyof Usage)[]).reduce(
    (total, kind) => total + used[kind] * PRICE[kind],
    0,
  ) / 1_000_000;
