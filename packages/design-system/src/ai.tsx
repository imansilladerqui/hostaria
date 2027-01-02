"use client";

import { type ReactNode, useState } from "react";
import { Spark } from "./brand.js";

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
    <article className="flex animate-rise flex-col gap-3 rounded-[20px] border border-ai-line bg-ai-surface p-5 text-ink">
      <p className="flex items-center gap-2 text-xs font-bold text-ai">
        <Spark />
        <span className="text-ai-ink">Proposed by {proposedBy}</span>
      </p>
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-xl border border-ai-line px-3 py-2.5 wrap-anywhere">
        <dt className="text-ai-ink">Now</dt>
        <dd className="text-ai-ink">{from}</dd>
        <dt className="text-ai-ink">Proposed</dt>
        <dd className="font-semibold text-action-ink">{to}</dd>
      </dl>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => decide("confirm", onConfirm)}
          disabled={Boolean(waiting)}
          aria-busy={waiting === "confirm" || undefined}
          className="inline-flex items-center gap-2 h-10 animate-aurora cursor-pointer rounded-full bg-aurora px-5 font-semibold text-on-aurora hover:opacity-90"
        >
          {spinner("confirm")}
          Confirm change
        </button>
        <button
          type="button"
          onClick={() => decide("discard", onDiscard)}
          disabled={Boolean(waiting)}
          aria-busy={waiting === "discard" || undefined}
          className="inline-flex items-center gap-2 h-10 cursor-pointer rounded-full border border-ai-line px-4 font-semibold text-ai-ink transition-colors hover:border-ai hover:text-ink"
        >
          {spinner("discard")}
          Discard
        </button>
      </div>
    </article>
  );
};

/** A warning or explanation about what an AI may do. */
export const AiNote = ({ children }: { children: ReactNode }) => (
  <p className="flex gap-2.5 rounded-xl border border-ai-line bg-ai-surface p-3.5 text-ai-ink">
    <span className="mt-0.5 text-ai">
      <Spark />
    </span>
    <span>{children}</span>
  </p>
);
