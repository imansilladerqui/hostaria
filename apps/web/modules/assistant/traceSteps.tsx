import { Badge } from "@hostaria/design-system";
import { type T, useT } from "@/lib/i18n";
import { type Step, seconds, type Trace } from "./trace";

const detail = (step: Step, t: T) =>
  step.kind === "tool"
    ? seconds(step.ms)
    : t("assistant.tokensInFromCacheTo", {
        time: seconds(step.ms),
        inputTokens: step.inputTokens,
        cacheReadTokens: step.cacheReadTokens,
        cacheWriteTokens: step.cacheWriteTokens,
        outputTokens: step.outputTokens,
      });

/** What happened, in order: each call to the model and each tool it used. */
export const TraceSteps = ({ trace }: { trace: Trace }) => {
  const t = useT();
  return (
    <>
      <p className="text-muted">
        {trace.model ?? t("assistant.noModelAnswered")}. {seconds(trace.ms)} {t("assistant.inAll")}
      </p>
      <ol className="grid gap-item">
        {trace.steps.map((step, index) => (
          // The steps of a stored answer never move.
          // biome-ignore lint/suspicious/noArrayIndexKey: their place is what tells them apart
          <li key={index} className="grid gap-tight rounded-field border border-line p-item">
            <span className="flex flex-wrap items-center gap-near font-semibold">
              {step.kind === "tool" ? step.name : t("assistant.model")}
              {(step.kind === "tool" ? step.failed : step.stop === "error") ? (
                <Badge tone="neutral">{t("assistant.failed")}</Badge>
              ) : null}
            </span>
            <span className="text-small text-muted">{detail(step, t)}</span>
          </li>
        ))}
      </ol>
    </>
  );
};
