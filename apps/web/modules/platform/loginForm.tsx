"use client";

import { Button, PasswordField, TextField } from "@hostaria/design-system";
import { startAuthentication } from "@simplewebauthn/browser";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { problem } from "@/lib/notice";
import { SecondStep } from "./secondStep";

const KeyIcon = () => (
  <svg
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="7.5" cy="15.5" r="4.5" />
    <path d="M10.7 12.3 21 2M16 7l3 3" />
  </svg>
);

export const LoginForm = ({ onDone }: { onDone: () => void }) => {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [needsPasskey, setNeedsPasskey] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const result = await api<{ secondFactor?: string[] }>("session", "POST", {
        email: form.get("email"),
        password: form.get("password"),
      });
      if (!result.secondFactor) return onDone();
      setNeedsPasskey(true);
      setBusy(false);
    } catch (cause) {
      problem(cause);
      setBusy(false);
    }
  };

  const signInWithPasskey = async () => {
    setBusy(true);
    try {
      const optionsJSON = await api<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
        "session/passwordless/options",
        "POST",
      );
      const response = await startAuthentication({ optionsJSON });
      await api("session/passwordless", "POST", { response });
      onDone();
    } catch (cause) {
      problem(cause);
      setBusy(false);
    }
  };

  if (needsPasskey) {
    return <SecondStep onDone={onDone} onStartAgain={() => setNeedsPasskey(false)} />;
  }
  return (
    <div className="flex flex-col gap-group">
      <Button variant="primary" className="self-center" busy={busy} onClick={signInWithPasskey}>
        <KeyIcon />
        {t("auth.signInWithAPasskey")}
      </Button>
      <p className="flex items-center gap-item text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
        {t("auth.orWithYourPassword")}
      </p>
      <form onSubmit={submit} className="flex flex-col gap-group">
        <TextField
          label={t("auth.email")}
          name="email"
          type="email"
          autoComplete="username"
          required
        />
        <PasswordField
          label={t("auth.password")}
          name="password"
          autoComplete="current-password"
          required
        />
        <div className="mt-item flex flex-wrap items-center justify-between gap-item">
          <Link href="/forgot" className="text-muted underline">
            {t("auth.forgotYourPassword")}
          </Link>
          <Button type="submit" busy={busy}>
            {busy ? t("auth.signingIn") : t("auth.signIn")}
          </Button>
        </div>
      </form>
    </div>
  );
};
