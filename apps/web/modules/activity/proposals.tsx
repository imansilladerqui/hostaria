import { ProposalCard } from "@hostaria/design-system";

export type Proposal = {
  id: string;
  clientName: string;
  kind: string;
  payload: Record<string, string>;
};

/** What each kind of proposal would change, in words. */
const describe = ({ kind, payload }: Proposal, currentName: string) => {
  if (kind === "set_category_price") {
    return {
      title: `Change a price at ${payload.hotel}`,
      from: `${payload.category}, as it is now`,
      to: payload.price
        ? `${payload.category}: ${payload.price} ${payload.currency} per night`
        : `${payload.category}: no price`,
    };
  }
  if (kind === "add_records") {
    return {
      title: `Add records to ${payload.hotel}`,
      from: "Not in the hotel yet",
      to: payload.summary ?? "",
    };
  }
  return kind === "invite_staff"
    ? {
        title: `Invite someone to ${payload.hotel}`,
        from: "Not on the team",
        to: `${payload.name} <${payload.email}>, ${payload.role}`,
      }
    : { title: "Change your name", from: currentName, to: payload.name ?? "" };
};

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
      {...describe(proposal, currentName)}
      onConfirm={() => onDecide(proposal.id, "confirm")}
      onDiscard={() => onDecide(proposal.id, "reject")}
    />
  ));
