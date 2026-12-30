"use client";

import type { Reservation } from "@hostaria/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { Overlay } from "@/components/ui/overlay";
import { Section } from "@/components/ui/panel";
import { useTranslation } from "@/lib/useTranslation";
import { type StayState, useStay } from "../useStay";
import { useTravellers } from "../useTravellers";
import { TravellerFields } from "./travellerFields";

/** Capa 3 · los botones de llegada y salida de una reserva, con su formulario. */
export const StayActions = ({ reservation }: { reservation: Reservation }) => {
  const state = useStay(reservation);
  const { t } = useTranslation();
  return (
    <>
      {state.canCheckIn && (
        <span className="flex flex-wrap items-center gap-2">
          {state.onlineReceived ? (
            <Badge tone="ok">{t("checkIn.onlineReceived")}</Badge>
          ) : (
            <Button disabled={state.link.pending} onClick={state.link.copy}>
              {t("checkIn.link")}
            </Button>
          )}
          {state.checkInBlocker && (
            <span className="text-[13px] text-muted">{state.checkInBlocker}</span>
          )}
          <Button variant="primary" disabled={!!state.checkInBlocker} onClick={state.form.start}>
            {t("checkIn.action")}
          </Button>
        </span>
      )}
      {state.canCheckOut && (
        <Button variant="primary" onClick={state.checkOut.ask}>
          {t("checkOut.action")}
        </Button>
      )}
      <CheckInPanel state={state} code={reservation.code} />
      <Confirm
        open={state.checkOut.open}
        title={t("checkOut.title", { code: reservation.code })}
        confirmLabel={t("checkOut.action")}
        pending={state.checkOut.pending}
        onConfirm={state.checkOut.confirm}
        onClose={state.checkOut.close}
      >
        <p>{state.checkOut.early ? t("checkOut.early") : t("checkOut.body")}</p>
      </Confirm>
    </>
  );
};

const CheckInPanel = ({ state, code }: { state: StayState; code: string }) => {
  const { t } = useTranslation();
  const form = state.form;
  return (
    <Overlay
      open={form.open}
      onClose={form.close}
      title={t("checkIn.title", { code })}
      footer={
        <>
          <Button onClick={form.close}>{t("common.cancel")}</Button>
          <Button variant="primary" disabled={form.saving} onClick={form.submit}>
            {t("checkIn.confirm")}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          form.submit();
        }}
      >
        <p className="text-[13px] text-muted">
          {t("checkIn.help")} {t("checkIn.requiredNote")}
        </p>
        {form.travellers.map((traveller, index) => {
          const errors = form.errors[index] ?? {};
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: el orden es la identidad (0 = titular).
            <fieldset key={index} className="flex flex-col gap-3 border-t border-line pt-4">
              <legend className="pb-2 font-semibold">
                {index === 0 ? t("checkIn.holder") : t("checkIn.traveller", { number: index + 1 })}
              </legend>
              <TravellerFields
                values={traveller}
                errors={errors}
                isRequired={(field) => form.isRequired(traveller, field)}
                onChange={(field, value) => form.set(index, field, value)}
              />
            </fieldset>
          );
        })}
      </form>
    </Overlay>
  );
};

/** Capa 3 · quiénes se alojan. Solo para quien puede ver datos personales. */
export const TravellersSection = ({ reservationId }: { reservationId: string }) => {
  const { t } = useTranslation();
  const state = useTravellers(reservationId);
  if (state.guests.length === 0) return null;
  return (
    <Section title={t("checkIn.travellers")}>
      <ul className="flex flex-col gap-2">
        {state.guests.map((guest) => (
          <li key={guest.id} className="flex flex-col">
            <span className="font-semibold">
              {guest.name}
              {guest.isHolder && (
                <span className="ml-2 text-xs font-normal text-muted">{t("checkIn.holder")}</span>
              )}
            </span>
            <span className="text-[13px] text-muted">{guest.document}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
};
