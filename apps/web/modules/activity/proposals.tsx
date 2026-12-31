import { ProposalCard } from "@hostaria/design-system";

export type Proposal = { id: string; clientName: string; payload: { name: string } };

/** Changes an AI asked for, waiting for your decision. */
export const Proposals = ({
  proposals,
  currentName,
  onDecide,
}: {
  proposals: Proposal[];
  currentName: string;
  onDecide: (id: string, decision: "confirm" | "reject") => void;
}) =>
  proposals.map((proposal) => (
    <ProposalCard
      key={proposal.id}
      proposedBy={proposal.clientName}
      title="Change your name"
      from={currentName}
      to={proposal.payload.name}
      onConfirm={() => onDecide(proposal.id, "confirm")}
      onDiscard={() => onDecide(proposal.id, "reject")}
    />
  ));
