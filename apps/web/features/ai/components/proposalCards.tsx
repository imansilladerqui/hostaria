"use client";

import { ChevronDown, MessageCircle, Undo2 } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Spark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { type ProposalId, type ProposalsState, useProposals } from "../useProposals";

type Proposal = ProposalsState["proposals"][number];
const stagger = (index: number): CSSProperties => ({ animationDelay: `${index * 60}ms` });

/**
 * Capa 3 · las tarjetas de hostar.ia dentro de una sección (Planning, Tarifas…). Oscuras y con
 * la aurora de la landing: una propuesta nunca se confunde con un dato. Sin IA conectada, o sin
 * nada que proponer, no ocupan sitio.
 */
export const SectionProposals = ({ only }: { only: readonly ProposalId[] }) => {
  const state = useProposals(only);
  if (state.loading || state.isError || state.proposals.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {state.proposals.map((proposal, index) => (
        <ProposalCard key={proposal.id} proposal={proposal} index={index} />
      ))}
    </div>
  );
};

const ProposalCard = ({ proposal, index }: { proposal: Proposal; index: number }) => {
  const { t } = useTranslation();
  return (
    <article
      style={stagger(index)}
      className="ai-glass flex animate-msg-in flex-col gap-3 rounded-[20px] p-5 text-white"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
        <span className="flex size-6 items-center justify-center text-ai">
          <Spark size={16} />
        </span>
        <span className="animate-aurora text-aurora">hostar.ia</span>
        <span className="text-ai-ink">· {proposal.area}</span>
        {proposal.done && (
          <span className="rounded-full bg-ok px-2 py-0.5 text-ok-ink">{t("ai.applied")}</span>
        )}
      </div>
      <h2 className="font-display text-lg font-semibold">{proposal.title}</h2>
      {!proposal.done && <p className="text-[13px] leading-relaxed text-ai-ink">{proposal.why}</p>}

      {proposal.expanded && (
        <div className="flex flex-col overflow-hidden rounded-xl border border-ai-line bg-[#0a0e18]/50">
          <div className="grid grid-cols-[minmax(0,0.6fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-3 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-ai-ink">
            <span>{t("ai.col.what")}</span>
            <span>{t("ai.col.now")}</span>
            <span>{t("ai.col.proposed")}</span>
          </div>
          <ul>
            {proposal.shownChanges.map((change) => (
              <li
                key={`${change.what}-${change.from}`}
                className="grid grid-cols-[minmax(0,0.6fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-3 border-t border-ai-line px-3 py-2 text-[13px]"
              >
                <span className="font-semibold">{change.what}</span>
                <span className="text-ai-ink">{change.from}</span>
                <span className="font-semibold text-ai">{change.to}</span>
              </li>
            ))}
          </ul>
          {proposal.moreChanges > 0 && (
            <span className="border-t border-ai-line px-3 py-2 text-xs text-ai-ink">
              {t("ai.more", { count: proposal.moreChanges })}
            </span>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {proposal.done ? (
          proposal.canUndo ? (
            <button
              type="button"
              disabled={proposal.busy}
              onClick={proposal.undo}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-ai-line px-4 font-semibold text-ai-ink transition-colors hover:border-ai hover:text-white disabled:opacity-50"
            >
              <Undo2 aria-hidden="true" size={16} />
              {t("ai.undo")}
            </button>
          ) : (
            <span className="text-[13px] text-ai-ink">{t("ai.doneRates")}</span>
          )
        ) : (
          <>
            <Button
              variant="primary"
              disabled={proposal.busy}
              onClick={proposal.apply}
              className="animate-aurora rounded-full bg-aurora text-ai-surface hover:bg-aurora hover:opacity-90"
            >
              {proposal.busy ? t("ai.applying") : proposal.applyLabel}
            </Button>
            <button
              type="button"
              aria-expanded={proposal.expanded}
              onClick={proposal.toggle}
              className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-full border border-ai-line px-4 font-semibold text-white transition-colors hover:border-ai"
            >
              {proposal.expanded ? t("ai.hideChanges") : t("ai.showChanges")}
              <ChevronDown
                aria-hidden="true"
                size={16}
                className={cn("transition-transform", proposal.expanded && "rotate-180")}
              />
            </button>
            <button
              type="button"
              onClick={proposal.discard}
              className="h-10 cursor-pointer px-2 text-[13px] text-ai-ink hover:text-white"
            >
              {t("ai.discard")}
            </button>
          </>
        )}
        {/* La IA solo trabaja (y gasta) si se le pregunta: el chat, con la duda ya escrita. */}
        <Link
          href={`/hostaria?q=${encodeURIComponent(proposal.question)}`}
          className="ml-auto inline-flex items-center gap-1.5 text-[13px] font-semibold text-ai hover:underline"
        >
          <MessageCircle aria-hidden="true" size={15} />
          {t("ai.askAbout")}
        </Link>
      </div>
    </article>
  );
};
