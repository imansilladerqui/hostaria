"use client";

import { type ReactNode, useState } from "react";
import { Spark } from "./brand.js";
import { useT } from "./language.js";

/** What an AI proposes, in the AI's voice: dark surface, spark and aurora. A person decides. */
export const ProposalCard = ({
  proposedBy,
  title,
  from,
  to,
  onConfirm,
  onDiscard,
}: {
  proposedBy: string;
  title: string;
  from: string;
  to: string;
  /** A promise, if it goes to the server: the card then waits for it. */
  onConfirm: () => unknown;
  onDiscard: () => unknown;
}) => {
  const t = useT();
  const [waiting, setWaiting] = useState<"confirm" | "discard">();
  const decide = async (which: "confirm" | "discard", act: () => unknown) => {
    const answer = act();
    // Nothing to wait for unless it went to the server.
    if (!(answer instanceof Promise)) return;
    setWaiting(which);
    try {
      await answer;
    } finally {
      setWaiting(undefined);
    }
  };
  const spinner = (which: "confirm" | "discard") =>
    waiting === which ? (
      <span
        aria-hidden="true"
        className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
      />
    ) : null;
  return (
    <article className="flex animate-rise flex-col gap-item rounded-field border border-ai-line bg-ai-surface p-section text-ink">
      <p className="flex items-center gap-near text-caption font-bold text-ai">
        <Spark />
        <span className="text-ai-ink">
          {t("ds.proposedBy")} {proposedBy}
        </span>
      </p>
      <h2 className="font-display text-title font-semibold">{title}</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-group gap-y-tight rounded-field border border-ai-line px-item py-item wrap-anywhere">
        <dt className="text-ai-ink">{t("ds.now")}</dt>
        <dd className="text-ai-ink">{from}</dd>
        <dt className="text-ai-ink">{t("ds.proposed")}</dt>
        <dd className="font-semibold text-action-ink">{to}</dd>
      </dl>
      <div className="flex flex-wrap gap-near">
        <button
          type="button"
          onClick={() => decide("confirm", onConfirm)}
          disabled={Boolean(waiting)}
          aria-busy={waiting === "confirm" || undefined}
          className="inline-flex items-center gap-near h-control-sm animate-aurora cursor-pointer rounded-full bg-aurora px-section font-semibold text-on-aurora hover:opacity-90"
        >
          {spinner("confirm")}
          {t("ds.confirmChange")}
        </button>
        <button
          type="button"
          onClick={() => decide("discard", onDiscard)}
          disabled={Boolean(waiting)}
          aria-busy={waiting === "discard" || undefined}
          className="inline-flex items-center gap-near h-control-sm cursor-pointer rounded-full border border-ai-line px-group font-semibold text-ai-ink transition-colors hover:border-ai hover:text-ink"
        >
          {spinner("discard")}
          {t("ds.discard")}
        </button>
      </div>
    </article>
  );
};

/** A warning or explanation about what an AI may do. */
export const AiNote = ({ children }: { children: ReactNode }) => (
  <p className="flex gap-item rounded-field border border-ai-line bg-ai-surface p-group text-ai-ink">
    <span className="mt-hair text-ai">
      <Spark />
    </span>
    <span>{children}</span>
  </p>
);
