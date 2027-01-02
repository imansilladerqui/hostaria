"use client";

import { Button, ProposalCard } from "@hostaria/design-system";
import { useState } from "react";
import { useT } from "@/lib/i18n";

/** Nothing is saved: it shows that a change waits for a person. */
export const ExampleProposal = () => {
  const t = useT();
  const [answer, setAnswer] = useState<string>();

  if (answer) {
    return (
      <div role="status" className="flex flex-col gap-item rounded-panel bg-ground p-section">
        <p className="font-semibold">{answer}</p>
        <Button onClick={() => setAnswer(undefined)}>{t("landing.showTheProposalAgain")}</Button>
      </div>
    );
  }

  return (
    <ProposalCard
      proposedBy={t("landing.yourAssistant")}
      title={t("landing.changeTheNameOnThe")}
      from={t("landing.frontDesk")}
      to={t("landing.nightReception")}
      onConfirm={() => setAnswer(t("landing.confirmedInHostarIaThe"))}
      onDiscard={() => setAnswer(t("landing.discardedNothingChanged"))}
    />
  );
};
