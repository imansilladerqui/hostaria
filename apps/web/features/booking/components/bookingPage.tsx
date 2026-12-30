"use client";

import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { useTranslation } from "@/lib/useTranslation";
import { type BookingState, useBooking } from "../useBooking";

const onSubmit = (submit: () => void) => (event: FormEvent) => {
  event.preventDefault();
  submit();
};

/** Capa 3 · la página de reservas de un hotel. Solo pinta: lo que decide vive en useBooking. */
export const BookingPage = ({ slug }: { slug: string }) => {
  const state = useBooking(slug);
  const { t, locale, setLocale } = useTranslation();
  const other = locale === "es" ? "en" : "es";
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
      <div className="flex justify-end">
        <Button lang={other} onClick={() => setLocale(other)}>
          {other === "en" ? "English" : "Español"}
        </Button>
      </div>
      {state.loading ? (
        <Loading label={t("booking.loading")} />
      ) : state.missing || !state.hotel ? (
        <p role="alert">{t("booking.missing")}</p>
      ) : (
        <>
          <header>
            <h1 className="font-display text-3xl font-semibold">{state.hotel.name}</h1>
            <p className="text-muted">{state.hotel.city}</p>
          </header>
          {state.paid ? (
            <Result paid={state.paid} />
          ) : (
            <>
              <Search search={state.search} today={state.hotel.today} />
              <Offers offers={state.offers} />
              {state.form && <Guest form={state.form} />}
            </>
          )}
        </>
      )}
    </main>
  );
};

const Result = ({ paid }: { paid: NonNullable<BookingState["paid"]> }) => {
  const { t } = useTranslation();
  if (paid.loading || paid.status === "pending") return <Loading label={t("booking.checking")} />;
  if (paid.status !== "paid") return <p role="alert">{t("booking.expired")}</p>;
  return (
    <section role="status" className="flex flex-col gap-2">
      <h2 className="font-display text-xl font-semibold">
        {t("booking.confirmed", { code: paid.code ?? "" })}
      </h2>
      <p>{paid.summary}</p>
      <a className="font-semibold text-action hover:underline" href={paid.checkinHref}>
        {t("booking.checkin")}
      </a>
    </section>
  );
};

const Search = ({ search, today }: { search: BookingState["search"]; today: string }) => {
  const { t } = useTranslation();
  return (
    <form noValidate className="grid gap-4 sm:grid-cols-4" onSubmit={onSubmit(search.submit)}>
      <Field
        label={t("reservations.col.checkIn")}
        error={search.invalid ? t("errors.bookingDates") : undefined}
      >
        <Input
          type="date"
          name="checkIn"
          min={today}
          value={search.values.checkIn}
          onChange={(e) => search.set("checkIn", e.target.value)}
        />
      </Field>
      <Field label={t("reservations.col.checkOut")}>
        <Input
          type="date"
          name="checkOut"
          min={search.values.checkIn || today}
          value={search.values.checkOut}
          onChange={(e) => search.set("checkOut", e.target.value)}
        />
      </Field>
      <Field label={t("booking.adults")}>
        <Input
          type="number"
          name="adults"
          min={1}
          max={20}
          inputMode="numeric"
          value={search.values.adults}
          onChange={(e) => search.set("adults", e.target.value)}
        />
      </Field>
      <Field label={t("booking.children")}>
        <Input
          type="number"
          name="children"
          min={0}
          max={20}
          inputMode="numeric"
          value={search.values.children}
          onChange={(e) => search.set("children", e.target.value)}
        />
      </Field>
      <Button type="submit" variant="primary" className="sm:col-span-4">
        {t("booking.search")}
      </Button>
    </form>
  );
};

const Offers = ({ offers }: { offers: BookingState["offers"] }) => {
  const { t } = useTranslation();
  if (offers.loading) return <Loading label={t("booking.searching")} />;
  if (offers.error) return <p role="alert">{offers.error}</p>;
  if (!offers.rows) return null;
  if (!offers.rows.length) return <p role="status">{t("booking.none")}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {offers.rows.map((offer) => (
        <li
          key={offer.key}
          className="flex flex-wrap items-center gap-3 rounded-lg border border-line p-4"
        >
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{offer.name}</h2>
            <p className="text-[13px] text-muted">{offer.description}</p>
            <p className="text-[13px]">
              {offer.plan} · {offer.cancellation}
            </p>
          </div>
          <span className="font-semibold tabular-nums">{offer.price}</span>
          <Button aria-pressed={offer.chosen} onClick={offer.choose}>
            {t("booking.choose")}
          </Button>
        </li>
      ))}
    </ul>
  );
};

const Guest = ({ form }: { form: NonNullable<BookingState["form"]> }) => {
  const { t } = useTranslation();
  const error = (name: string) => (form.invalid.includes(name) ? t("booking.required") : undefined);
  return (
    <form
      noValidate
      className="grid gap-4 border-t border-line pt-4 sm:grid-cols-3"
      onSubmit={onSubmit(form.submit)}
    >
      <Field label={t("booking.name")} error={error("guestName")}>
        <Input
          name="name"
          autoComplete="name"
          value={form.values.guestName}
          onChange={(e) => form.set("guestName", e.target.value)}
        />
      </Field>
      <Field label={t("booking.email")} error={error("guestEmail")}>
        <Input
          type="email"
          name="email"
          autoComplete="email"
          spellCheck={false}
          value={form.values.guestEmail}
          onChange={(e) => form.set("guestEmail", e.target.value)}
        />
      </Field>
      <Field label={t("booking.phone")} error={error("guestPhone")}>
        <Input
          type="tel"
          name="phone"
          autoComplete="tel"
          value={form.values.guestPhone}
          onChange={(e) => form.set("guestPhone", e.target.value)}
        />
      </Field>
      {form.error && (
        <p role="alert" className="text-danger sm:col-span-3">
          {form.error}
        </p>
      )}
      <Button type="submit" variant="primary" className="sm:col-span-3" disabled={form.pending}>
        {form.pending ? t("common.oneMoment") : t("booking.pay", { total: form.total })}
      </Button>
      <p className="text-[13px] text-muted sm:col-span-3">{t("booking.payNote")}</p>
    </form>
  );
};
