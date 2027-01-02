"use client";

import { AuthCard, Button, TextField } from "@hostaria/design-system";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { problem } from "@/lib/notice";

const ForgotPage = () => {
  const t = useT();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    setBusy(true);
    try {
      await api("password/forgot", "POST", { email });
      setSent(true);
    } catch (cause) {
      problem(cause);
    }
    setBusy(false);
  };

  return (
    <AuthCard heading={sent ? t("auth.checkYourEmail") : t("auth.forgotYourPassword")}>
      {sent ? (
        <p>{t("auth.ifThereIsAnAccount")}</p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-group">
          <TextField
            label={t("auth.email")}
            name="email"
            type="email"
            autoComplete="username"
            required
          />
          <Button type="submit" variant="primary" className="mt-item self-end" busy={busy}>
            {t("auth.sendMeALink")}
          </Button>
        </form>
      )}
      <Link href="/login" className="text-muted underline">
        {t("auth.backToSignIn")}
      </Link>
    </AuthCard>
  );
};

export default ForgotPage;
