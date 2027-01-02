"use client";

import { Button, Loading, Panel, Segmented, TextField } from "@hostaria/design-system";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { problem, success } from "@/lib/notice";
import { day } from "@/modules/hotels/desk";
import { type GuestStay, guestApi, type SavedTraveller } from "./guestApi";
import { GuestChat } from "./guestChat";
import { HotelPage } from "./hotelPage";
import { RoomChoice } from "./roomChoice";
import { MAX_TRAVELLERS, readTraveller, TravellerFields } from "./travellerFields";

type Draft = { key: number; saved?: SavedTraveller };

const Form = ({
  token,
  stay,
  onSaved,
}: {
  token: string;
  stay: GuestStay;
  onSaved: () => Promise<void>;
}) => {
  const t = useT();
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    stay.travellers.length ? stay.travellers.map((saved, key) => ({ key, saved })) : [{ key: 0 }],
  );
  const next = useRef(drafts.length);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  // The form is long: leaving by mistake would lose what was typed.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await guestApi(token, "stay", "PUT", {
        travellers: drafts.map((draft) => readTraveller(form, `t${draft.key}`)),
        arrivalTime: String(form.get("arrivalTime") ?? "") || null,
      });
      success(t("checkin.yourDetailsAreSaved"));
      setDirty(false);
      await onSaved();
    } catch (cause) {
      problem(cause);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} onInput={() => setDirty(true)} className="flex flex-col gap-group">
      {drafts.map((draft, index) => (
        <Panel
          key={draft.key}
          title={index === 0 ? t("checkin.you") : t("checkin.traveller", { value: index + 1 })}
          action={
            index === 0 ? undefined : (
              <Button onClick={() => setDrafts(drafts.filter((each) => each !== draft))}>
                {t("checkin.remove")}
              </Button>
            )
          }
        >
          <TravellerFields
            prefix={`t${draft.key}`}
            saved={draft.saved}
            lead={index === 0}
            booker={index === 0 ? stay.guest : undefined}
          />
        </Panel>
      ))}
      <Button
        className="self-start"
        disabled={drafts.length >= MAX_TRAVELLERS}
        onClick={() => {
          setDrafts([...drafts, { key: next.current }]);
          next.current += 1;
        }}
      >
        {t("checkin.addAnotherTraveller")}
      </Button>
      <Panel title={t("checkin.yourArrival")}>
        <TextField
          label={t("checkin.aroundWhatTimeOptional")}
          name="arrivalTime"
          type="time"
          defaultValue={stay.arrivalTime ?? ""}
        />
      </Panel>
      <p className="text-small text-muted">{t("checkin.spanishLawRoyalDecree9332")}</p>
      <Button type="submit" variant="primary" className="self-end" busy={busy}>
        {busy ? t("checkin.saving") : t("checkin.completeCheckIn")}
      </Button>
    </form>
  );
};

/** Where a guest's link lands. The token travels after `#`, so it is in no server log. */
export const GuestCheckin = () => {
  const t = useT();
  const [token, setToken] = useState<string>();
  const [stay, setStay] = useState<GuestStay>();
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [filling, setFilling] = useState(false);

  const load = useCallback(
    async (own: string) => {
      try {
        setStay(await guestApi<GuestStay>(own, "stay"));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t("checkin.somethingWentWrong"));
      }
    },
    [t],
  );

  useEffect(() => {
    const own = window.location.hash.slice(1);
    setToken(own);
    void load(own);
  }, [load]);

  if (!stay) return <Loading error={error} />;

  const done = stay.submitted && !editing;
  const saved = async () => {
    await load(token as string);
    setEditing(false);
    window.scrollTo({ top: 0 });
  };
  return (
    <HotelPage
      hotel={stay.hotel}
      summary={t("checkin.toRoomBookingCode", {
        city: stay.hotel.city,
        day: day(stay.checkIn),
        day2: day(stay.checkOut),
        category: stay.category,
        value: stay.room ? ` ${stay.room.number}` : "",
        code: stay.code,
      })}
    >
      {done ? (
        <>
          <Panel
            title={t("checkin.yourCheckInIsDone")}
            description={t("checkin.bringYourIdentityDocumentsAt")}
            action={<Button onClick={() => setEditing(true)}>{t("checkin.changeDetails")}</Button>}
          >
            {stay.qr ? (
              <figure className="flex flex-col items-center gap-near">
                {/* biome-ignore lint/performance/noImgElement: a data URL, there is nothing to optimise */}
                <img
                  src={stay.qr}
                  alt={t("checkin.qrCodeOfYourCheck")}
                  width={192}
                  height={192}
                  className="rounded-field bg-white p-near"
                />
                <figcaption className="text-center text-small text-muted">
                  {t("checkin.showItAtTheDesk")}
                </figcaption>
              </figure>
            ) : null}
          </Panel>
          {stay.roomChoice ? (
            <RoomChoice
              token={token as string}
              category={stay.category}
              onChosen={() => load(token as string)}
            />
          ) : null}
        </>
      ) : (
        <>
          {stay.chat ? (
            <Segmented
              label={t("checkin.howToCheckIn")}
              value={filling ? "form" : "chat"}
              options={[
                { value: "chat", label: t("checkin.chat") },
                { value: "form", label: t("checkin.form") },
              ]}
              onChange={(value) => setFilling(value === "form")}
            />
          ) : null}
          {/* Both stay: changing over must not lose what was typed in either. */}
          {stay.chat ? (
            <div hidden={filling}>
              <GuestChat
                token={token as string}
                firstName={stay.guest.name.split(" ")[0] ?? ""}
                onSaved={saved}
              />
            </div>
          ) : null}
          <div hidden={stay.chat && !filling}>
            <Form token={token as string} stay={stay} onSaved={saved} />
          </div>
        </>
      )}
    </HotelPage>
  );
};
