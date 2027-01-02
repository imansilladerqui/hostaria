"use client";

import { Button, SelectField, StayField, TextField } from "@hostaria/design-system";
import { type FormEvent, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { problem, success } from "@/lib/notice";
import { booked, type Desk, isLive, nextDay, orNothing } from "@/modules/hotels/desk";
import { toPrice } from "@/modules/hotels/inventory";
import { FormCard } from "./formCard";

/** What the chat understood of a booking someone asked for. */
export type BookingDraft = {
  guest?: string;
  room?: string;
  checkIn?: string;
  checkOut?: string;
  email?: string;
  phone?: string;
  /** Chosen in the form, kept when the chat adds to it. */
  guestId?: string;
  roomId?: string;
  price?: string;
};

const NEW = "new";
const same = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" }) === 0;

const Fields = ({
  path,
  desk,
  draft,
  onDone,
}: {
  path: string;
  desk: Desk;
  draft: BookingDraft;
  onDone: () => void;
}) => {
  const t = useT();
  const checkIn = draft.checkIn && draft.checkIn >= desk.today ? draft.checkIn : desk.today;
  const checkOut = draft.checkOut && draft.checkOut > checkIn ? draft.checkOut : nextDay(checkIn);
  const named = desk.guests.find((each) => draft.guest && same(each.name, draft.guest));
  // The room asked for, or else the first nobody holds on those nights.
  const [roomId, setRoomId] = useState(() => {
    const held = new Set(
      desk.bookings
        .filter((each) => isLive(each.status) && each.checkIn < checkOut && each.checkOut > checkIn)
        .map((each) => each.roomId),
    );
    const asked = desk.rooms.find((each) => each.number === draft.room);
    const chosen = desk.rooms.find((each) => each.id === draft.roomId);
    return (chosen ?? asked ?? desk.rooms.find((each) => !held.has(each.id)) ?? desk.rooms[0])?.id;
  });
  const [guestId, setGuestId] = useState(draft.guestId ?? named?.id ?? NEW);
  const [busy, setBusy] = useState(false);
  // A guest added before the booking was refused is not added twice.
  const added = useRef<string>(undefined);
  const room = desk.rooms.find((each) => each.id === roomId);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      let guest = guestId;
      if (guest === NEW) {
        added.current ??= (
          await api<{ id: string }>(`${path}/guests`, "POST", {
            name: typed.name,
            email: orNothing(typed.email),
            phone: orNothing(typed.phone),
            country: null,
            document: null,
          })
        ).id;
        guest = added.current;
      }
      const answer = await api(`${path}/bookings`, "POST", {
        guestId: guest,
        roomId,
        checkIn: typed.checkIn,
        checkOut: typed.checkOut,
        price: toPrice(typed.price),
      });
      success(booked(answer, t));
      onDone();
    } catch (cause) {
      problem(cause);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid items-start gap-group sm:grid-cols-2">
      <SelectField
        label={t("assistant.guest")}
        name="guestId"
        value={guestId}
        onChange={(event) => setGuestId(event.target.value)}
      >
        <option value={NEW}>{t("assistant.newGuest")}</option>
        {desk.guests.map((guest) => (
          <option key={guest.id} value={guest.id}>
            {guest.email ? `${guest.name} (${guest.email})` : guest.name}
          </option>
        ))}
      </SelectField>
      {guestId === NEW ? (
        <>
          <TextField
            label={t("assistant.name")}
            name="name"
            required
            maxLength={120}
            autoComplete="off"
            defaultValue={draft.guest ?? ""}
          />
          <TextField
            label={t("assistant.emailOptional")}
            name="email"
            type="email"
            maxLength={254}
            autoComplete="off"
            defaultValue={draft.email ?? ""}
          />
          <TextField
            label={t("assistant.phoneOptional")}
            name="phone"
            type="tel"
            maxLength={40}
            autoComplete="off"
            defaultValue={draft.phone ?? ""}
          />
        </>
      ) : null}
      <SelectField
        label={t("assistant.room")}
        name="roomId"
        value={roomId}
        onChange={(event) => setRoomId(event.target.value)}
      >
        {desk.rooms.map((each) => (
          <option key={each.id} value={each.id}>
            {`${each.number}, ${each.category}`}
          </option>
        ))}
      </SelectField>
      <TextField
        key={roomId}
        label={t("assistant.pricePerNight", { currency: desk.currency })}
        name="price"
        type="number"
        inputMode="decimal"
        defaultValue={draft.price ?? room?.price ?? ""}
        min={0.01}
        max={1000000}
        step={0.01}
      />
      <StayField
        label={t("assistant.stay")}
        checkInName="checkIn"
        checkOutName="checkOut"
        defaultCheckIn={checkIn}
        defaultCheckOut={checkOut}
        min={desk.today}
        className="sm:col-span-2"
      />
      <div className="flex justify-end gap-near sm:col-span-2">
        <Button onClick={onDone}>{t("assistant.discard")}</Button>
        <Button type="submit" variant="primary" busy={busy} disabled={!roomId}>
          {t("assistant.addBooking")}
        </Button>
      </div>
    </form>
  );
};

/** The booking form inside the chat: the same booking as from its screen, sent by a person. */
export const BookingCard = ({
  hotelId,
  draft,
  onDone,
}: {
  hotelId: string;
  draft: BookingDraft;
  onDone: () => void;
}) => {
  const t = useT();
  const path = `hotels/${encodeURIComponent(hotelId)}`;
  return (
    <FormCard title={t("assistant.newBooking")} path={path}>
      {(desk) => <Fields path={path} desk={desk} draft={draft} onDone={onDone} />}
    </FormCard>
  );
};
