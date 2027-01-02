"use client";

import { Button, Loading, Panel, TextField } from "@hostaria/design-system";
import { type FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { problem } from "@/lib/notice";
import type { Face } from "./guestApi";
import { HotelPage } from "./hotelPage";

/** Where a hotel's website sends its guests: code and email, and the link goes to that email. */
export const FindBooking = () => {
  const [hotelId, setHotelId] = useState<string>();
  const [hotel, setHotel] = useState<Face>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("hotel") ?? "";
    setHotelId(id);
    api<Face>(`checkin/hotels/${encodeURIComponent(id)}`).then(setHotel, () =>
      setError("Online check-in is not available. Contact the hotel."),
    );
  }, []);

  if (!hotel) return <Loading error={error} />;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await api("checkin/request", "POST", {
        hotelId,
        code: String(form.get("code")).trim(),
        email: String(form.get("email")).trim(),
      });
      setSent(true);
    } catch (cause) {
      problem(cause);
    }
    setBusy(false);
  };

  return (
    <HotelPage hotel={hotel} summary={`${hotel.city}. Online check-in.`}>
      {sent ? (
        <Panel
          title="Check your email"
          description="If there is a booking with that code and email, the link is on its way."
          action={<Button onClick={() => setSent(false)}>Try again</Button>}
        />
      ) : (
        <Panel title="Find your booking">
          <form onSubmit={submit} className="flex flex-col gap-group">
            <TextField
              label="Booking code"
              name="code"
              required
              minLength={4}
              maxLength={20}
              autoComplete="off"
              spellCheck={false}
            />
            <TextField
              label="Email you booked with"
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              spellCheck={false}
            />
            <Button type="submit" variant="primary" className="self-end" busy={busy}>
              {busy ? "Sending…" : "Send me the link"}
            </Button>
          </form>
        </Panel>
      )}
    </HotelPage>
  );
};
