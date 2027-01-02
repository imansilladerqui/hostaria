import type { useTranslations } from "next-intl";
import type { Key } from "@/lib/i18n";
export type Entry = {
  id: string;
  actorName: string;
  channel: "ui" | "ai" | "cli";
  clientName: string | null;
  action: string;
  detail: Record<string, string>;
  createdAt: string;
};

/** What each recorded action says. */
const SENTENCES: Record<string, Key> = {
  change_name: "activity.changedName",
  "session.started": "activity.signedIn",
  "session.failed": "activity.failedSignIn",
  "password.changed": "activity.changedPassword",
  "password.reset": "activity.resetPassword",
  "admin.removed": "activity.removedAdmin",
  "secondFactor.added": "activity.addedPasskey",
  "secondFactor.removed": "activity.removedPasskey",
  "avatar.changed": "activity.changedPhoto",
  "avatar.removed": "activity.removedPhoto",
  "admin.invited": "activity.invitedAdmin",
  "admin.invitationSent": "activity.sentAdminInvitation",
  "admin.invitationCancelled": "activity.cancelledInvitation",
  "admin.joined": "activity.joined",
  "hotel.created": "activity.createdHotel",
  "hotel.updated": "activity.updatedHotel",
  "staff.invited": "activity.addedStaff",
  "staff.invitationSent": "activity.resentStaffInvitation",
  "staff.removed": "activity.removedStaff",
  "category.created": "activity.addedCategory",
  "category.updated": "activity.changedCategory",
  "category.removed": "activity.removedCategory",
  "room.created": "activity.addedRoom",
  "room.updated": "activity.changedRoom",
  "room.removed": "activity.removedRoom",
  "price.changed": "activity.setPrice",
  "guest.created": "activity.addedGuest",
  "guest.updated": "activity.changedGuest",
  "guest.removed": "activity.removedGuest",
  "booking.created": "activity.booked",
  "booking.updated": "activity.changedBooking",
  "booking.cancelled": "activity.cancelledBooking",
  "records.added": "activity.addedRecords",
  "booking.checkedIn": "activity.checkedIn",
  "booking.checkedOut": "activity.checkedOut",
  "charge.added": "activity.addedCharge",
  "charge.removed": "activity.removedCharge",
  "payment.added": "activity.addedPayment",
  "payment.removed": "activity.removedPayment",
  "booking.noShow": "activity.noShow",
  "booking.extended": "activity.extendedStay",
  "booking.reopened": "activity.reopenedBooking",
  "booking.shortened": "activity.shortenedStay",
  "refund.added": "activity.addedRefund",
  "booking.moved": "activity.movedRoom",
  "checkin.configured": "activity.configuredCheckin",
  "checkin.keyCreated": "activity.createdKey",
  "checkin.keyRemoved": "activity.removedKey",
  "checkin.linkShared": "activity.sharedLink",
  "document.saved": "activity.savedDocument",
  "document.removed": "activity.removedDocument",
  "ai.switched": "activity.switchedAi",
  "ai.limitChanged": "activity.changedAiLimit",
  "staff.joined": "activity.joined",
};

const sentenceOf = ({ action, detail }: Entry) => {
  if (action !== "access.revoked") return SENTENCES[action];
  return detail.kind === "app" ? "activity.revokedApp" : "activity.closedSession";
};

const COUNTS = {
  categories: "common.countCategories",
  rooms: "common.countRooms",
  guests: "common.countGuests",
  bookings: "common.countBookings",
} as const;

/** What the log keeps in English words, said in the reader's language. */
const itemOf = ({ action, detail }: Entry, t: ReturnType<typeof useTranslations>) => {
  if (action === "ai.switched") return t(detail.item === "on" ? "activity.aiOn" : "activity.aiOff");
  if (action !== "records.added") return detail.item;
  return Object.entries(COUNTS)
    .map(
      ([word, key]) =>
        [key, Number(new RegExp(`(\\d+) ${word}`).exec(detail.item ?? "")?.[1])] as const,
    )
    .filter(([, count]) => count > 0)
    .map(([key, count]) => t(key, { count }))
    .join(", ");
};

/** `t` is next-intl's own: its `rich` puts the bold parts where each language wants them. */
export const describeEntry = (entry: Entry, t: ReturnType<typeof useTranslations>) => {
  const sentence = sentenceOf(entry);
  // An action this screen does not know yet shows as recorded.
  if (!sentence) return entry.action;
  return t.rich(sentence, {
    ...entry.detail,
    item: itemOf(entry, t) ?? "",
    b: (chunks) => <b>{chunks}</b>,
  });
};
