"use client";

import { SelectField, StayField, TextField } from "@hostaria/design-system";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { type Booking, type Desk, nextDay } from "./desk";
import { FieldsForm } from "./fieldsForm";
import { toPrice } from "./inventory";

/** A new booking, or the changes to one. The price starts as the room's own. */
export const BookingForm = ({
  desk,
  booking,
  start,
  busy,
  onSubmit,
}: {
  desk: Desk;
  booking?: Booking;
  /** Where a new booking starts from, such as a free room picked on the planning. */
  start?: { roomId: string; checkIn: string };
  busy: boolean;
  onSubmit: (body: Record<string, unknown>) => void;
}) => {
  const t = useT();
  const { guests, rooms, currency, today } = desk;
  const [roomId, setRoomId] = useState(booking?.roomId ?? start?.roomId ?? rooms[0]?.id);
  const usual = rooms.find((room) => room.id === roomId)?.price;
  // The price agreed stays while the booking stays in its room.
  const price = booking?.roomId === roomId ? booking?.price : usual;
  const checkIn = booking?.checkIn ?? start?.checkIn ?? today;

  return (
    <FieldsForm
      submit={booking ? t("bookings.saveBooking") : t("bookings.addBooking")}
      busy={busy}
      onSubmit={({ guestId, checkIn, checkOut, price }) =>
        onSubmit({ guestId, roomId, checkIn, checkOut, price: toPrice(price) })
      }
    >
      <SelectField label={t("bookings.guest")} name="guestId" defaultValue={booking?.guestId}>
        {guests.map((guest) => (
          <option key={guest.id} value={guest.id}>
            {guest.email ? `${guest.name} (${guest.email})` : guest.name}
          </option>
        ))}
      </SelectField>
      <SelectField
        label={t("bookings.room2")}
        name="roomId"
        value={roomId}
        onChange={(event) => setRoomId(event.target.value)}
      >
        {rooms.map((room) => (
          <option key={room.id} value={room.id}>
            {room.number}
          </option>
        ))}
      </SelectField>
      <StayField
        label={t("bookings.stay")}
        checkInName="checkIn"
        checkOutName="checkOut"
        defaultCheckIn={checkIn}
        defaultCheckOut={booking?.checkOut ?? nextDay(checkIn)}
        min={booking ? [checkIn, today].sort()[0] : today}
        className="sm:col-span-2"
      />
      <TextField
        key={roomId}
        label={t("bookings.pricePerNight2", { currency })}
        name="price"
        type="number"
        inputMode="decimal"
        defaultValue={price ?? ""}
        placeholder={t("bookings.noDefaultPriceSet")}
        min={0.01}
        max={1000000}
        step={0.01}
      />
    </FieldsForm>
  );
};
