import type { Booking, Guest } from "./desk";
import { FieldsForm } from "./fieldsForm";
import { GuestFields, toGuest } from "./guestFields";
import type { Screen } from "./hotelScreen";

/** Opens the check-in: the guest's details are completed and the stay starts, together. */
export const askCheckIn = <T,>(
  ask: Screen<T>["ask"],
  booking: Booking,
  guest: Guest | undefined,
  busy: boolean,
) =>
  ask({
    title: `Check in ${guest?.name}`,
    fields: (send) => (
      <FieldsForm
        submit="Check in"
        busy={busy}
        onSubmit={(fields) =>
          send({
            path: `bookings/${booking.id}/check-in`,
            method: "POST",
            body: toGuest(fields),
            done: "Checked in",
          })
        }
      >
        <GuestFields guest={guest} allNeeded />
      </FieldsForm>
    ),
  });
