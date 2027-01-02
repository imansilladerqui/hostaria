import { ProposalCard } from "@hostaria/design-system";
import { type T, useT } from "@/lib/i18n";

export type Proposal = {
  id: string;
  clientName: string;
  kind: string;
  payload: Record<string, string>;
};

/** What each kind of proposal would change, in words. */
const describe = ({ kind, payload }: Proposal, currentName: string, t: T) => {
  if (kind === "set_category_price") {
    return {
      title: t("activity.changeAPriceAt", { hotel: payload.hotel }),
      from: t("activity.asItIsNow", { category: payload.category }),
      to: payload.price
        ? t("activity.pricePerNight", {
            category: payload.category,
            price: payload.price,
            currency: payload.currency,
          })
        : t("activity.noPrice", { category: payload.category }),
    };
  }
  if (kind === "check_in_guest") {
    return {
      title: t("activity.checkInAt", { guest: payload.guest, hotel: payload.hotel }),
      from: t("activity.roomNotCheckedIn", { room: payload.room }),
      to: t("activity.checkedInWithTheirDetails"),
    };
  }
  if (kind === "send_checkin_link") {
    return {
      title: t("activity.emailTheLink", { guest: payload.guest }),
      from: t("activity.nothingSentNow"),
      to: t("activity.aLinkForRoom", { room: payload.room }),
    };
  }
  if (kind === "add_records") {
    return {
      title: t("activity.addRecordsTo", { hotel: payload.hotel }),
      from: t("activity.notInTheHotelYet"),
      to: payload.summary ?? "",
    };
  }
  return kind === "invite_staff"
    ? {
        title: t("activity.inviteSomeoneTo", { hotel: payload.hotel }),
        from: t("activity.notOnTheTeam"),
        to: `${payload.name} <${payload.email}>, ${payload.role}`,
      }
    : { title: t("activity.changeYourName"), from: currentName, to: payload.name ?? "" };
};

/** Changes an AI asked for, waiting for your decision. */
export const Proposals = ({
  proposals,
  currentName,
  onDecide,
}: {
  proposals: Proposal[];
  currentName: string;
  onDecide: (id: string, decision: "confirm" | "reject") => unknown;
}) => {
  const t = useT();
  return proposals.map((proposal) => (
    <ProposalCard
      key={proposal.id}
      proposedBy={proposal.clientName}
      {...describe(proposal, currentName, t)}
      onConfirm={() => onDecide(proposal.id, "confirm")}
      onDiscard={() => onDecide(proposal.id, "reject")}
    />
  ));
};
