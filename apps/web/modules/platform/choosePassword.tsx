"use client";

import { AuthCard, Button, PasswordField, toast } from "@hostaria/design-system";
import { type FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { problem } from "@/lib/notice";

/** Where a one-time link lands. Its token travels after `#`, never in logs. */
export const ChoosePassword = ({ heading, path }: { heading: string; path: string }) => {
  const t = useT();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = form.get("password");
    if (password !== form.get("repeat")) return void toast.error(t("auth.thePasswordsDoNotMatch"));
    setBusy(true);
    try {
      await api(path, "POST", { token: window.location.hash.slice(1), password });
      setDone(true);
    } catch (cause) {
      problem(cause);
    }
    setBusy(false);
  };

  return (
    <AuthCard heading={done ? t("auth.yourPasswordIsReady") : heading}>
      {done ? (
        <div className="flex justify-center">
          <Button variant="primary" onClick={() => window.location.assign("/login")}>
            {t("auth.goToSignIn")}
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-group">
          <p className="text-muted">{t("auth.atLeast14CharactersA")}</p>
          <PasswordField
            label={t("auth.password")}
            name="password"
            autoComplete="new-password"
            minLength={14}
            required
          />
          <PasswordField
            label={t("auth.repeatIt")}
            name="repeat"
            autoComplete="new-password"
            minLength={14}
            required
          />
          <Button type="submit" variant="primary" className="mt-item self-end" busy={busy}>
            {busy ? t("auth.saving") : t("auth.setPassword")}
          </Button>
        </form>
      )}
    </AuthCard>
  );
};
