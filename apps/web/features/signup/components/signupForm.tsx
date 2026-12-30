"use client";

import Link from "next/link";
import { Logo } from "@/components/brand";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { PasswordInput } from "@/components/ui/passwordInput";
import { useTranslation } from "@/lib/useTranslation";
import { type SignupState, useSignup } from "../useSignup";

/** Capa 3 · la página de alta. Solo pinta: todo lo que decide vive en useSignup. */
export const SignupForm = () => {
  const state = useSignup();
  const { t } = useTranslation();
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="flex w-full max-w-lg flex-col gap-6 rounded-panel border border-line bg-surface p-8">
        <span className="flex items-center gap-2.5 font-display text-2xl font-bold tracking-tight">
          <Logo size={36} />
          <span>
            hostar<span className="text-action">.ia</span>
          </span>
        </span>
        {state.status === "checking" && <Loading label={t("signup.checking")} />}
        {state.status === "invalid" && <BadLink problem={state.problem} />}
        {state.status === "ready" && <Form state={state} />}
      </div>
    </main>
  );
};

const BadLink = ({ problem }: { problem: string | null }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-lg font-semibold">{t("signup.badLink.title")}</h1>
      {problem && <p className="font-medium text-danger">{problem}</p>}
      <p className="text-muted">{t("signup.badLink.help")}</p>
      <Link href="/login" className={buttonVariants({ variant: "primary" })}>
        {t("signup.toLogin")}
      </Link>
    </div>
  );
};

const Form = ({ state }: { state: SignupState }) => {
  const { t } = useTranslation();
  const { errors } = state;
  return (
    <form onSubmit={state.submit} className="flex flex-col gap-6" noValidate>
      <div className="flex flex-col gap-1">
        {state.team ? (
          <>
            <h1 className="text-lg font-semibold">
              {t("signup.join.heading", { hotel: state.hotelName })}
            </h1>
            <p className="text-muted">{t("signup.join.intro", { role: state.roleLabel })}</p>
          </>
        ) : (
          <>
            <h1 className="text-lg font-semibold">{t("signup.heading")}</h1>
            <p className="text-muted">{t("signup.intro", { jobTitle: state.jobTitle })}</p>
          </>
        )}
      </div>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 font-display font-semibold">{t("signup.account")}</legend>
        <Field label={t("common.email")}>
          <Input value={state.email} readOnly autoComplete="username" />
        </Field>
        {state.existing ? (
          <>
            <p className="rounded-control bg-action-tint px-3 py-2 text-[13px] text-action-ink">
              {t("signup.existing")}
            </p>
            <Field label={t("signup.existingPassword")} error={errors.password}>
              <PasswordInput name="password" autoComplete="current-password" required />
            </Field>
          </>
        ) : (
          <>
            <Field label={t("signup.name")} error={errors.name}>
              <Input name="name" autoComplete="name" required />
            </Field>
            <Field
              label={t("signup.password")}
              error={errors.password}
              hint={t("signup.passwordHint", { min: state.passwordMin })}
            >
              <PasswordInput
                name="password"
                autoComplete="new-password"
                minLength={state.passwordMin}
                required
              />
            </Field>
          </>
        )}
      </fieldset>

      {!state.team && <HotelFields state={state} />}

      {state.failure && (
        <p role="alert" className="text-danger">
          {state.failure}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <Button type="submit" variant="primary" disabled={state.submitting}>
          {state.team
            ? state.submitting
              ? t("signup.join.submitting")
              : t("signup.join.submit")
            : state.submitting
              ? t("signup.submitting")
              : t("signup.submit")}
        </Button>
        <p className="text-center text-xs text-muted">
          {t("signup.expires", { date: state.expires })}
        </p>
      </div>
    </form>
  );
};

/** Los datos fiscales: solo al dar de alta un hotel nuevo. */
const HotelFields = ({ state }: { state: SignupState }) => {
  const { t } = useTranslation();
  const { errors } = state;
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-1 font-display font-semibold">{t("signup.hotel")}</legend>
      <p className="text-[13px] text-muted">{t("signup.fiscalHint")}</p>
      <Field label={t("signup.hotelName")} error={errors.hotelName}>
        <Input
          name="hotelName"
          defaultValue={state.hotelName}
          autoComplete="organization"
          required
        />
      </Field>
      <Field label={t("signup.legalName")} error={errors.legalName}>
        <Input name="legalName" required />
      </Field>
      <Field label={t("signup.taxId")} error={errors.taxId}>
        <Input name="taxId" required />
      </Field>
      <Field label={t("signup.address")} error={errors.address}>
        <Input name="address" autoComplete="street-address" required />
      </Field>
    </fieldset>
  );
};
