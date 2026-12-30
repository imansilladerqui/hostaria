"use client";

import { LanguageSwitch } from "@/components/languageSwitch";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Overlay } from "@/components/ui/overlay";
import { PageHeader, Section } from "@/components/ui/panel";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { useAccount } from "../useAccount";

/** Capa 3 · «Mi cuenta». Solo pinta: lo que decide vive en useAccount. */
export const AccountView = () => {
  const state = useAccount();
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t("title.account")} subtitle={t("account.subtitle")} />
      {state.loading ? (
        <Loading label={t("account.loading")} />
      ) : (
        <>
          <Section title={t("account.profile.title")}>
            <div className="flex items-center gap-4">
              <span
                aria-hidden="true"
                className="flex size-14 items-center justify-center rounded-full bg-action font-display text-xl font-semibold text-white"
              >
                {state.initials}
              </span>
              <dl className="flex flex-col">
                <dt className="sr-only">{t("account.profile.name")}</dt>
                <dd className="text-lg font-bold">{state.name}</dd>
                <dt className="sr-only">{t("account.profile.email")}</dt>
                <dd className="text-muted">{state.email}</dd>
              </dl>
              <Button className="ml-auto" onClick={state.logout}>
                {t("nav.logout")}
              </Button>
            </div>
          </Section>

          <Section title={t("account.name.title")} description={t("account.name.description")}>
            <form
              {...state.nameForm}
              onSubmit={state.saveName}
              noValidate
              className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
            >
              <Field label={t("account.name.firstName")} error={state.nameErrors.firstName}>
                <Input name="firstName" autoComplete="given-name" defaultValue={state.firstName} />
              </Field>
              <Field label={t("account.name.lastName")} error={state.nameErrors.lastName}>
                <Input name="lastName" autoComplete="family-name" defaultValue={state.lastName} />
              </Field>
              <Button
                type="submit"
                variant="primary"
                disabled={state.savingName || !state.nameChanged}
              >
                {state.savingName ? t("common.saving") : t("common.save")}
              </Button>
            </form>
          </Section>

          <Section
            title={t("account.language.title")}
            description={t("account.language.description")}
          >
            <LanguageSwitch showNames onChange={state.saveLocale} />
          </Section>

          {state.hotels.length > 0 && (
            <Section
              title={t("account.hotels.title")}
              description={t("account.hotels.description")}
              actions={
                state.canAddHotel && (
                  <Button onClick={state.openAddHotel}>{t("account.hotels.add")}</Button>
                )
              }
            >
              <ul className="flex flex-col gap-1.5">
                {state.hotels.map((hotel) => (
                  <li
                    key={hotel.id}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2",
                      hotel.current ? "bg-action-tint" : "bg-ground",
                    )}
                  >
                    <span className="font-semibold">{hotel.name}</span>
                    <span className="text-muted">· {hotel.role}</span>
                    {hotel.current && (
                      <span className="text-xs font-semibold text-action">
                        {t("myHotels.youAreHere")}
                      </span>
                    )}
                    {hotel.canEditSettings && (
                      <button
                        type="button"
                        disabled={state.switching}
                        onClick={() => state.openSettings(hotel.id, hotel.current)}
                        className="ml-auto text-sm font-semibold text-action underline-offset-4 hover:underline disabled:opacity-50"
                      >
                        {t("account.hotels.settings")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Overlay
            open={state.addingHotel}
            onClose={state.closeAddHotel}
            side="center"
            title={t("account.hotels.addTitle")}
          >
            <form onSubmit={state.submitHotel} noValidate className="flex flex-col gap-4">
              <p className="text-[13px] text-muted">{t("account.hotels.addHint")}</p>
              <Field label={t("signup.hotelName")} error={state.hotelErrors.name}>
                <Input name="name" autoComplete="organization" required />
              </Field>
              <Field label={t("signup.legalName")} error={state.hotelErrors.legalName}>
                <Input name="legalName" required />
              </Field>
              <Field label={t("signup.taxId")} error={state.hotelErrors.taxId}>
                <Input name="taxId" required />
              </Field>
              <Field label={t("signup.address")} error={state.hotelErrors.address}>
                <Input name="address" autoComplete="street-address" required />
              </Field>
              <div className="flex justify-end gap-2">
                <Button type="button" onClick={state.closeAddHotel}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" variant="primary" disabled={state.creatingHotel}>
                  {state.creatingHotel ? t("account.hotels.creating") : t("account.hotels.create")}
                </Button>
              </div>
            </form>
          </Overlay>
        </>
      )}
    </>
  );
};
