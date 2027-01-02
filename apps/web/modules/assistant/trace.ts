import { say } from "@/lib/say";

type Tokens = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

export type Step =
  | ({ kind: "model"; ms: number; stop: string } & Tokens)
  | { kind: "tool"; name: string; ms: number; failed: boolean };

export type Trace = {
  id: string;
  createdAt: string;
  source: "staff" | "guest";
  hotel: string;
  person: string | null;
  model: string | null;
  outcome: "answered" | "refused" | "tooManySteps" | "failed";
  ms: number;
  steps: Step[];
};

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

const stepTokens = (step: Tokens) =>
  step.inputTokens + step.outputTokens + step.cacheReadTokens + step.cacheWriteTokens;

export const tokensOf = (trace: Trace) =>
  trace.steps.reduce((sum, step) => sum + (step.kind === "model" ? stepTokens(step) : 0), 0);

export const toolsOf = (trace: Trace) =>
  trace.steps.flatMap((step) => (step.kind === "tool" ? [step.name] : [])).join(", ") ||
  say("common.none");
