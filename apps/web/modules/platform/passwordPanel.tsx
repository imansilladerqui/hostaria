"use client";

import { Button, Panel, PasswordField } from "@hostaria/design-system";
import { type FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { confirmWithPasskey } from "./confirmWithPasskey";

/** A new password, proven with the current one or with the passkey. */
export const PasswordPanel = ({
  hasPasskey,
  onChange,
}: {
  hasPasskey: boolean;
  onChange: (action: () => Promise<unknown>, done: string) => Promise<boolean>;
}) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const done = await onChange(async () => {
      const proof = hasPasskey ? await confirmWithPasskey() : { password: form.get("current") };
      await api("password", "POST", { ...proof, newPassword: form.get("newPassword") });
    }, t("account.passwordChanged"));
    setBusy(false);
    if (done) setOpen(false);
  };

  return (
    <Panel title={t("account.password")} description={t("account.changingItSignsOutYour")}>
      {open ? (
        <form onSubmit={submit} className="grid items-start gap-group sm:grid-cols-2">
          {hasPasskey ? (
            <p className="text-muted sm:col-span-2">{t("account.youWillConfirmItWith")}</p>
          ) : (
            <PasswordField
              label={t("account.currentPassword")}
              name="current"
              autoComplete="current-password"
              required
              autoFocus
            />
          )}
          <PasswordField
            label={t("account.newPassword")}
            name="newPassword"
            autoComplete="new-password"
            minLength={14}
            required
          />
          <div className="mt-item flex justify-end gap-near sm:col-span-2">
            <Button type="submit" variant="primary" busy={busy}>
              {t("account.savePassword")}
            </Button>
            <Button busy={busy} onClick={() => setOpen(false)}>
              {t("account.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <span>
          <Button onClick={() => setOpen(true)}>{t("account.changePassword")}</Button>
        </span>
      )}
    </Panel>
  );
};
