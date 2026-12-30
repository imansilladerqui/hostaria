"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Overlay } from "@/components/ui/overlay";
import { Section } from "@/components/ui/panel";
import { Select, Textarea } from "@/components/ui/select";
import { MessageDraftSection } from "@/features/ai/components/messageDraftSection";
import { StayActions, TravellersSection } from "@/features/guests/components/stayActions";
import { InvoicesSection } from "@/features/invoices/components/invoicesSection";
import { Tour } from "@/features/tour/tour";
import type { Translate } from "@/lib/i18n";
import { useTranslation } from "@/lib/useTranslation";
import { type ReservationDetailState, useReservationDetail } from "../useReservationDetail";

const focusFirstError = (event: FormEvent<HTMLFormElement>, ok: boolean) => {
  const form = event.currentTarget;
  if (!ok)
    requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
};

/** Capa 3 · ficha de reserva (boceto «Reserva»): estancia, precio, huésped y viajeros. */
export const ReservationDetailView = ({ id }: { id: string }) => {
  const state = useReservationDetail(id);
  const { t } = useTranslation();
  const r = state.reservation;
  const formatLongDate = state.formatLongDate;

  if (state.notFound) {
    return (
      <Section title={t("detail.notFound")} description={t("detail.notFoundBody")}>
        <Link href="/reservas" className="text-action underline">
          {t("detail.back")}
        </Link>
      </Section>
    );
  }
  if (state.loading || !r) return <Loading label={t("detail.loading")} />;

  const nightsLabel = t("planning.nights", { count: r.nights });
  const people = `${t("detail.adults", { count: r.adults })}${
    r.children ? t("detail.children", { count: r.children }) : ""
  }`;

  return (
    <>
      <nav
        aria-label={t("detail.breadcrumb")}
        className="flex items-center gap-1 text-[13px] text-muted"
      >
        <Link href="/reservas" className="hover:text-ink hover:underline">
          {t("title.reservations")}
        </Link>
        <ChevronRight aria-hidden="true" size={14} />
        <span className="text-ink">{r.code}</span>
      </nav>

      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="font-display text-[28px] font-semibold tracking-tight">{r.guestName}</h1>
        <Badge tone={state.statusTone}>{state.statusLabel}</Badge>
        {r.payment !== "none" && (
          <Badge tone={r.payment === "paid" ? "ok" : "pending"}>
            {t(`detail.payment.${r.payment}`)}
          </Badge>
        )}
        <span className="text-subtle">
          {r.code} · {state.source}
          {r.externalRef ? ` · ${r.externalRef}` : ""}
        </span>
        <span className="text-subtle">{arrivalHint(state, t)}</span>
        <Link
          href={state.planningHref}
          className="mr-auto font-semibold text-action hover:underline"
        >
          {t("detail.seeInPlanning")}
        </Link>
        <div data-tour="reservation-actions" className="flex flex-wrap items-center gap-2">
          <StayActions reservation={r} />
          {state.editable && <Button onClick={state.move.start}>{t("detail.changeStay")}</Button>}
          {state.cancellable && (
            <Button variant="danger" onClick={state.cancel.ask}>
              {t("detail.cancelEllipsis")}
            </Button>
          )}
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-5">
          <Section title={t("detail.stay")}>
            <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Fact
                label={t("reservations.col.checkIn")}
                value={capitalize(formatLongDate(r.checkIn))}
              />
              <Fact
                label={t("reservations.col.checkOut")}
                value={capitalize(formatLongDate(r.checkOut))}
              />
              <Fact
                label={t("reservations.col.room")}
                value={`${state.roomLabel} · ${state.typeLabel}`}
              />
              <Fact label={t("detail.nightsAndPeople")} value={`${nightsLabel} · ${people}`} />
              <Fact
                label={t("detail.plan")}
                value={state.planLabel}
                className="col-span-2 md:col-span-4"
              />
            </dl>
          </Section>

          <Section data-tour="reservation-nights" title={t("detail.pricePerNight")}>
            <table className="w-full text-left [&_td]:py-2 [&_th]:pb-2 [&_th]:text-xs [&_th]:font-semibold [&_th]:text-muted">
              <thead>
                <tr>
                  <th>{t("detail.night")}</th>
                  <th className="text-right">{t("detail.amount")}</th>
                </tr>
              </thead>
              <tbody className="[&_tr]:border-t [&_tr]:border-line">
                {r.nightly.map((night) => (
                  <tr key={night.date}>
                    <td className="first-letter:uppercase">{formatLongDate(night.date)}</td>
                    <td className="text-right tabular-nums">{state.fmt(night.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-line-strong">
                  <td className="pt-3 font-semibold">{t("detail.totalStay")}</td>
                  <td className="pt-3 text-right font-display text-2xl font-semibold tabular-nums">
                    {state.fmt(r.totalCents)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </Section>

          <Section data-tour="reservation-policy" title={t("rates.plans.policy")}>
            <p
              className={
                state.cancellable && !state.cancel.info?.free ? "text-pending-ink" : "text-subtle"
              }
            >
              {state.policyText}
            </p>
          </Section>
        </div>

        <aside className="flex flex-col gap-5">
          <InvoicesSection reservationId={r.id} />
          <Section
            data-tour="reservation-guest"
            title={t("detail.guest")}
            actions={
              state.editable && (
                <Button className="h-9 px-3" onClick={state.guest.start}>
                  {t("common.edit")}
                </Button>
              )
            }
          >
            <dl className="flex flex-col gap-3">
              <Fact label={t("common.name")} value={r.guestName} />
              <Fact label={t("common.email")} value={r.guestEmail ?? "—"} />
              <Fact label={t("common.phone")} value={r.guestPhone ?? "—"} />
              <Fact label={t("detail.people")} value={people} />
            </dl>
          </Section>
          {state.canSeeGuests && <TravellersSection reservationId={r.id} />}
          <MessageDraftSection reservationId={r.id} />
          <Section title={t("common.notes")}>
            <p className="whitespace-pre-line text-subtle">{r.notes || t("detail.noNotes")}</p>
          </Section>
        </aside>
      </div>

      <GuestPanel state={state} />
      <MovePanel state={state} />
      <Confirm
        open={state.cancel.open}
        title={t("detail.cancelTitle", { code: r.code })}
        confirmLabel={
          state.cancel.info?.free
            ? t("detail.cancelFree")
            : t("detail.cancelCharge", { fee: state.fmt(state.cancel.info?.feeCents ?? 0) })
        }
        pending={state.cancel.pending}
        onConfirm={state.cancel.confirm}
        onClose={state.cancel.close}
      >
        <p>{state.policyText}</p>
        <p className="mt-2">{t("detail.cancelBody")}</p>
      </Confirm>
      <Tour tour={state.tour} />
    </>
  );
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const arrivalHint = (state: ReservationDetailState, t: Translate) => {
  if (state.reservation?.status !== "confirmed") return "";
  const days = state.arrivesIn;
  if (days === 0) return t("detail.arrivesToday");
  if (days === 1) return t("detail.arrivesTomorrow");
  if (days > 1) return t("detail.arrivesIn", { count: days });
  return t("detail.noShow");
};

const Fact = ({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) => (
  <div className={className}>
    <dt className="text-[13px] text-muted">{label}</dt>
    <dd className="font-medium">{value}</dd>
  </div>
);

const GuestPanel = ({ state }: { state: ReservationDetailState }) => {
  const { guest } = state;
  const values = guest.values;
  const { t } = useTranslation();
  return (
    <Overlay
      open={guest.open}
      onClose={guest.close}
      title={t("detail.guestData")}
      footer={
        <div className="flex gap-2">
          <Button onClick={guest.close}>{t("common.cancel")}</Button>
          <Button
            type="submit"
            form="guest-form"
            variant="primary"
            className="ml-auto"
            disabled={guest.saving || !guest.dirty}
          >
            {guest.saving ? t("common.saving") : t("detail.saveChanges")}
          </Button>
        </div>
      }
    >
      {values && (
        <form
          id="guest-form"
          noValidate
          className="grid grid-cols-2 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            focusFirstError(event, guest.save());
          }}
        >
          <Field label={t("detail.fullName")} error={guest.errors.guestName} className="col-span-2">
            <Input
              autoComplete="off"
              value={values.guestName}
              onChange={(e) => guest.set("guestName", e.target.value)}
            />
          </Field>
          <Field
            label={t("common.email")}
            error={guest.errors.guestEmail}
            hint={t("common.optional")}
          >
            <Input
              type="email"
              autoComplete="off"
              value={values.guestEmail}
              onChange={(e) => guest.set("guestEmail", e.target.value)}
            />
          </Field>
          <Field
            label={t("common.phone")}
            error={guest.errors.guestPhone}
            hint={t("common.optional")}
          >
            <Input
              type="tel"
              autoComplete="off"
              value={values.guestPhone}
              onChange={(e) => guest.set("guestPhone", e.target.value)}
            />
          </Field>
          <Field label={t("detail.adults")} error={guest.errors.adults}>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={12}
              value={values.adults}
              onChange={(e) => guest.set("adults", e.target.value)}
            />
          </Field>
          <Field label={t("detail.children")} error={guest.errors.children}>
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={12}
              value={values.children}
              onChange={(e) => guest.set("children", e.target.value)}
            />
          </Field>
          <Field label={t("common.notes")} error={guest.errors.notes} className="col-span-2">
            <Textarea value={values.notes} onChange={(e) => guest.set("notes", e.target.value)} />
          </Field>
          <p className="col-span-2 text-[13px] text-muted">{t("detail.peopleNote")}</p>
        </form>
      )}
    </Overlay>
  );
};

const MovePanel = ({ state }: { state: ReservationDetailState }) => {
  const { move } = state;
  const values = move.values;
  const r = state.reservation;
  const preview = move.preview;
  const { t } = useTranslation();
  const priceNote = (() => {
    if (!preview || !r) return null;
    if (preview.kind === "same_price")
      return { tone: "muted", text: t("detail.samePrice", { total: state.fmt(r.totalCents) }) };
    const quote = preview.quote;
    if (quote.state === "ok") {
      const diff = quote.totalCents - r.totalCents;
      const delta =
        diff === 0
          ? t("detail.same")
          : diff > 0
            ? t("detail.more", { amount: state.fmt(diff) })
            : t("detail.less", { amount: state.fmt(-diff) });
      return {
        tone: "ink",
        text: t("detail.newTotal", { total: state.fmt(quote.totalCents), delta }),
      };
    }
    if (quote.state === "missing_rates")
      return {
        tone: "danger",
        text: t("detail.noPriceFor", { dates: quote.dates.join(", ") }),
      };
    if (quote.state === "min_stay")
      return { tone: "danger", text: t("detail.minStay", { count: quote.minStay }) };
    return {
      tone: "muted",
      text: move.quoteLoading ? t("detail.calculating") : t("detail.chooseDates"),
    };
  })();
  return (
    <Overlay
      open={move.open}
      onClose={move.close}
      title={t("detail.changeStay")}
      footer={
        <>
          <p
            aria-live="polite"
            className={
              priceNote?.tone === "danger"
                ? "text-danger"
                : priceNote?.tone === "ink"
                  ? "font-semibold"
                  : "text-muted"
            }
          >
            {priceNote?.text}
          </p>
          <div className="flex gap-2">
            <Button onClick={move.close}>{t("common.cancel")}</Button>
            <Button
              type="submit"
              form="move-form"
              variant="primary"
              className="ml-auto"
              disabled={move.saving || !move.dirty}
            >
              {move.saving ? t("common.saving") : t("detail.saveChange")}
            </Button>
          </div>
        </>
      }
    >
      {values && (
        <form
          id="move-form"
          noValidate
          className="grid grid-cols-2 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            focusFirstError(event, move.save());
          }}
        >
          <Field
            label={t("reservations.col.checkIn")}
            error={move.errors.checkIn}
            hint={move.lockCheckIn ? t("detail.alreadyArrived") : undefined}
          >
            <Input
              type="date"
              disabled={move.lockCheckIn}
              value={values.checkIn}
              onChange={(e) => move.set("checkIn", e.target.value)}
            />
          </Field>
          <Field label={t("reservations.col.checkOut")} error={move.errors.checkOut}>
            <Input
              type="date"
              min={values.checkIn}
              value={values.checkOut}
              onChange={(e) => move.set("checkOut", e.target.value)}
            />
          </Field>
          <Field label={t("detail.roomType")} error={move.errors.roomTypeId} className="col-span-2">
            <Select
              value={values.roomTypeId}
              onChange={(e) => move.set("roomTypeId", e.target.value)}
            >
              {move.typeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t("reservations.col.room")}
            error={move.errors.roomId}
            className="col-span-2"
            hint={t("detail.unassignedHint")}
          >
            <Select value={values.roomId} onChange={(e) => move.set("roomId", e.target.value)}>
              <option value="">{t("reservations.unassigned")}</option>
              {move.roomOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <p className="col-span-2 text-[13px] text-muted">{t("detail.moveNote")}</p>
        </form>
      )}
    </Overlay>
  );
};
