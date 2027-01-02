import type { BookingDraft } from "./bookingCard";
import type { CheckInDraft } from "./checkInCard";

export type Form =
  | ({ kind: "booking" } & BookingDraft)
  | ({ kind: "checkIn" } & CheckInDraft)
  | { kind: "memory"; note: string };

/** What the server is told of a form still open: which one, never what is typed in it. */
export const opened = (form: Form) => {
  // A note to confirm has nothing to be filled from later messages.
  if (form.kind === "memory") return undefined;
  return form.kind === "booking"
    ? { kind: form.kind }
    : { kind: form.kind, bookingId: form.bookingId };
};

const typedIn = (form: HTMLFormElement) =>
  Object.fromEntries(
    [...new FormData(form)].filter((entry): entry is [string, string] => Boolean(entry[1])),
  );

/**
 * What the chat brings for the form already on the screen goes on top of what is in it, so nothing
 * typed or chosen by hand is lost. Anything else starts a form of its own.
 */
export const filled = (before: Form | undefined, next: Form, on: HTMLElement | null): Form => {
  const form = on?.querySelector("form");
  if (!form || next.kind === "memory" || before?.kind !== next.kind) return next;
  const typed = typedIn(form);
  if (next.kind === "checkIn") {
    return before.kind === "checkIn" && before.bookingId === next.bookingId
      ? { ...before, ...typed, ...next }
      : next;
  }
  const { name, ...rest } = typed;
  const kept: Record<string, string> = { ...rest, ...(name ? { guest: name } : {}) };
  // Another guest or room said in the chat wins over the one chosen in the form.
  if (next.guest) delete kept.guestId;
  if (next.room) {
    delete kept.roomId;
    delete kept.price;
  }
  return { ...before, ...kept, ...next };
};
