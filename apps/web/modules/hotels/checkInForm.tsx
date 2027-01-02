import type { T } from "@/lib/i18n";
import type { Booking, Guest } from "./desk";
import { FieldsForm } from "./fieldsForm";
import { GuestFields, toGuest } from "./guestFields";
import type { Screen } from "./hotelScreen";

/** Opens the check-in: the guest's details are completed and the stay starts, together. */
export const askCheckIn = <Data,>(
  t: T,
  ask: Screen<Data>["ask"],
  booking: Booking,
  guest: Guest | undefined,
  busy: boolean,
) =>
  ask({
    title: t("bookings.checkInNamed", { name: guest?.name ?? "" }),
    fields: (send) => (
      <FieldsForm
        submit={t("bookings.checkIn3")}
        busy={busy}
        onSubmit={(fields) =>
          send({
            path: `bookings/${booking.id}/check-in`,
            method: "POST",
            body: toGuest(fields),
            done: t("bookings.checkedIn"),
          })
        }
      >
        <GuestFields guest={guest} allNeeded />
      </FieldsForm>
    ),
  });
