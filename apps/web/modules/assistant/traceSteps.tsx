import { Badge } from "@hostaria/design-system";
import { type Step, seconds, type Trace } from "./trace";

const detail = (step: Step) =>
  step.kind === "tool"
    ? seconds(step.ms)
    : `${seconds(step.ms)}. Tokens: ${step.inputTokens} in, ${step.cacheReadTokens} from cache, ${step.cacheWriteTokens} to cache, ${step.outputTokens} out.`;

/** What happened, in order: each call to the model and each tool it used. */
export const TraceSteps = ({ trace }: { trace: Trace }) => (
  <>
    <p className="text-muted">
      {trace.model ?? "No model answered"}. {seconds(trace.ms)} in all.
    </p>
    <ol className="grid gap-3">
      {trace.steps.map((step, index) => (
        // The steps of a stored answer never move.
        // biome-ignore lint/suspicious/noArrayIndexKey: their place is what tells them apart
        <li key={index} className="grid gap-1 rounded-control border border-line p-3">
          <span className="flex flex-wrap items-center gap-2 font-semibold">
            {step.kind === "tool" ? step.name : "Model"}
            {(step.kind === "tool" ? step.failed : step.stop === "error") ? (
              <Badge tone="neutral">Failed</Badge>
            ) : null}
          </span>
          <span className="text-[13px] text-muted">{detail(step)}</span>
        </li>
      ))}
    </ol>
  </>
);
