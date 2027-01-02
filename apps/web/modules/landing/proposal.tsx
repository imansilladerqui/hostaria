"use client";

import { Button, ProposalCard } from "@hostaria/design-system";
import { useState } from "react";

/** Nothing is saved: it shows that a change waits for a person. */
export const ExampleProposal = () => {
  const [answer, setAnswer] = useState<string>();

  if (answer) {
    return (
      <div role="status" className="flex flex-col gap-item rounded-panel bg-ground p-section">
        <p className="font-semibold">{answer}</p>
        <Button onClick={() => setAnswer(undefined)}>Show the proposal again</Button>
      </div>
    );
  }

  return (
    <ProposalCard
      proposedBy="your assistant"
      title="Change the name on the account"
      from="Front desk"
      to="Night reception"
      onConfirm={() => setAnswer("Confirmed. In hostar.ia the change would be applied now.")}
      onDiscard={() => setAnswer("Discarded. Nothing changed.")}
    />
  );
};
