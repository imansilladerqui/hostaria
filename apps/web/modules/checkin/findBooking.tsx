"use client";

import { Button, Loading, Panel, TextField } from "@hostaria/design-system";
import { type FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { problem } from "@/lib/notice";
import type { Face } from "./guestApi";
import { HotelPage } from "./hotelPage";

/** Where a hotel's website sends its guests: code and email, and the link goes to that email. */
export const FindBooking = () => {
  const t = useT();
  const [hotelId, setHotelId] = useState<string>();
  const [hotel, setHotel] = useState<Face>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("hotel") ?? "";
    setHotelId(id);
    api<Face>(`checkin/hotels/${encodeURIComponent(id)}`).then(setHotel, () =>
      setError(t("checkin.onlineCheckInIsNot")),
    );
  }, [t]);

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
    <HotelPage hotel={hotel} summary={t("checkin.onlineCheckIn2", { city: hotel.city })}>
      {sent ? (
        <Panel
          title={t("checkin.checkYourEmail")}
          description={t("checkin.ifThereIsABooking")}
          action={<Button onClick={() => setSent(false)}>{t("checkin.tryAgain")}</Button>}
        />
      ) : (
        <Panel title={t("checkin.findYourBooking")}>
          <form onSubmit={submit} className="flex flex-col gap-group">
            <TextField
              label={t("checkin.bookingCode")}
              name="code"
              required
              minLength={4}
              maxLength={20}
              autoComplete="off"
              spellCheck={false}
            />
            <TextField
              label={t("checkin.emailYouBookedWith")}
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              spellCheck={false}
            />
            <Button type="submit" variant="primary" className="self-end" busy={busy}>
              {busy ? t("checkin.sending") : t("checkin.sendMeTheLink")}
            </Button>
          </form>
        </Panel>
      )}
    </HotelPage>
  );
};
