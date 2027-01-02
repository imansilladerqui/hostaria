"use client";

import { Button } from "@hostaria/design-system";
import { type FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { problem, success } from "@/lib/notice";
import type { Desk } from "@/modules/hotels/desk";
import { GuestFields, toGuest } from "@/modules/hotels/guestFields";
import { FormCard } from "./formCard";

/** What the chat was told about a check-in someone asked for. */
export type CheckInDraft = {
  bookingId: string;
  email?: string;
  phone?: string;
  country?: string;
  document?: string;
};

const Fields = ({
  path,
  desk,
  draft,
  onDone,
}: {
  path: string;
  desk: Desk;
  draft: CheckInDraft;
  onDone: () => void;
}) => {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const booking = desk.bookings.find((each) => each.id === draft.bookingId);
  const guest = desk.guests.find((each) => each.id === booking?.guestId);
  if (!booking || !guest)
    return <p className="text-muted">{t("assistant.thatBookingIsNoLonger")}</p>;
  const { bookingId, ...told } = draft;
  const room = desk.rooms.find((each) => each.id === booking.roomId)?.number;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      await api(`${path}/bookings/${bookingId}/check-in`, "POST", toGuest(fields));
      success(t("assistant.checkedIn"));
      onDone();
    } catch (cause) {
      problem(cause);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid items-start gap-group sm:grid-cols-2">
      <p className="text-muted sm:col-span-2">
        {guest.name}
        {t("assistant.room2")} {room}.
      </p>
      <GuestFields guest={{ ...guest, ...told }} allNeeded />
      <div className="flex justify-end gap-near sm:col-span-2">
        <Button onClick={onDone}>{t("assistant.discard")}</Button>
        <Button type="submit" variant="primary" busy={busy}>
          {t("assistant.checkIn")}
        </Button>
      </div>
    </form>
  );
};

/** The check-in form inside the chat: the same check-in as at the desk, sent by a person. */
export const CheckInCard = ({
  hotelId,
  draft,
  onDone,
}: {
  hotelId: string;
  draft: CheckInDraft;
  onDone: () => void;
}) => {
  const t = useT();
  const path = `hotels/${encodeURIComponent(hotelId)}`;
  return (
    <FormCard title={t("assistant.checkIn2")} path={path}>
      {(desk) => <Fields path={path} desk={desk} draft={draft} onDone={onDone} />}
    </FormCard>
  );
};
