"use client";

import { Button } from "@/components/ui/button";
import { Loading } from "@/components/ui/loading";
import { TravellerFields } from "@/features/guests/components/travellerFields";
import { useTranslation } from "@/lib/useTranslation";
import { useOnlineCheckin } from "../useOnlineCheckin";

/** Capa 3 · lo que ve el huésped al abrir su enlace. */
export const OnlineCheckinForm = () => {
  const state = useOnlineCheckin();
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
        <Loading label={t("onlineCheckin.loading")} />
      ) : state.sent ? (
        <p role="status" className="font-display text-xl font-semibold">
          {t("onlineCheckin.done")}
        </p>
      ) : state.broken || !state.stay ? (
        <p role="alert">{t("onlineCheckin.broken")}</p>
      ) : (
        <form
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            state.submit();
          }}
        >
          <header>
            <h1 className="font-display text-3xl font-semibold">{state.stay.hotel}</h1>
            <p className="text-muted">{state.stay.dates}</p>
            <p className="mt-3">{t("onlineCheckin.intro")}</p>
            {state.stay.submitted && (
              <p className="mt-2 text-[13px] text-muted">{t("onlineCheckin.again")}</p>
            )}
          </header>
          {state.travellers.map((traveller, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: el orden es la identidad (0 = titular).
            <fieldset key={index} className="flex flex-col gap-3 border-t border-line pt-4">
              <legend className="pb-2 font-semibold">
                {index === 0 ? t("checkIn.holder") : t("checkIn.traveller", { number: index + 1 })}
              </legend>
              <TravellerFields
                values={traveller}
                errors={state.errors[index] ?? {}}
                isRequired={(field) => state.isRequired(traveller, field)}
                onChange={(field, value) => state.set(index, field, value)}
              />
            </fieldset>
          ))}
          <p className="text-[13px] text-muted">{t("onlineCheckin.privacy")}</p>
          {state.failed && (
            <p role="alert" className="text-danger">
              {state.failed}
            </p>
          )}
          <Button type="submit" variant="primary" disabled={state.sending}>
            {state.sending ? t("common.saving") : t("onlineCheckin.send")}
          </Button>
        </form>
      )}
    </main>
  );
};
