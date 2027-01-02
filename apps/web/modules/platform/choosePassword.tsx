"use client";

import { AuthCard, Button, PasswordField, toast } from "@hostaria/design-system";
import { type FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { problem } from "@/lib/notice";

/** Where a one-time link lands. Its token travels after `#`, never in logs. */
export const ChoosePassword = ({ heading, path }: { heading: string; path: string }) => {
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = form.get("password");
    if (password !== form.get("repeat")) return void toast.error("The passwords do not match");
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
    <AuthCard heading={done ? "Your password is ready" : heading}>
      {done ? (
        <div className="flex justify-center">
          <Button variant="primary" onClick={() => window.location.assign("/login")}>
            Go to sign in
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-group">
          <p className="text-muted">At least 14 characters. A few unrelated words work well.</p>
          <PasswordField
            label="Password"
            name="password"
            autoComplete="new-password"
            minLength={14}
            required
          />
          <PasswordField
            label="Repeat it"
            name="repeat"
            autoComplete="new-password"
            minLength={14}
            required
          />
          <Button type="submit" variant="primary" className="mt-item self-end" busy={busy}>
            {busy ? "Saving…" : "Set password"}
          </Button>
        </form>
      )}
    </AuthCard>
  );
};
