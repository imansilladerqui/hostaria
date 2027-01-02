"use client";

import { Button, Panel, PasswordField, Row, Switch } from "@hostaria/design-system";
import { startRegistration } from "@simplewebauthn/browser";
import { type FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { locale } from "@/lib/locale";
import { browserName } from "./browserName";
import { confirmWithPasskey } from "./confirmWithPasskey";
import { SignInPath } from "./signInPath";

export type Factors = {
  factors: { id: string; label: string; createdAt: string }[];
  /** True just after signing in: changes need no further proof. */
  recentSignIn: boolean;
};

/** The change waiting to be confirmed. */
type Pending = { kind: "add" } | { kind: "off" } | { kind: "remove"; id: string; label: string };

/** The device names itself after the browser it was added from. */
const addPasskey = async (proof: object) => {
  const optionsJSON = await api<Parameters<typeof startRegistration>[0]["optionsJSON"]>(
    "factors/passkey/options",
    "POST",
    proof,
  );
  const response = await startRegistration({ optionsJSON });
  await api("factors/passkey", "POST", { response, label: browserName(navigator.userAgent) });
};

/** The switch for two-step verification. Passwords are only for accounts without a passkey. */
export const TwoStep = ({
  data,
  compulsory,
  onChange,
}: {
  data: Factors;
  /** Administrators cannot turn it off, only change devices. */
  compulsory?: boolean;
  onChange: (action: () => Promise<unknown>, done: string) => Promise<boolean>;
}) => {
  const t = useT();
  const [pending, setPending] = useState<Pending>();
  const [busy, setBusy] = useState(false);
  const on = data.factors.length > 0;

  const needsPassword = !on && !data.recentSignIn;

  const apply = async (change: Pending, password?: string) => {
    setBusy(true);
    const done = await onChange(
      async () => {
        const proof = data.recentSignIn ? {} : on ? await confirmWithPasskey() : { password };
        if (change.kind === "add") await addPasskey(proof);
        else if (change.kind === "off") await api("factors/disable", "POST", proof);
        else await api(`factors/${change.id}/remove`, "POST", proof);
      },
      change.kind === "add"
        ? t("account.passkeyAdded")
        : change.kind === "off"
          ? t("account.twoStepVerificationIsOff")
          : t("account.passkeyRemoved"),
    );
    setBusy(false);
    if (done) setPending(undefined);
  };

  /** Adding needs no questions unless the sign-in is old; taking away is always confirmed. */
  const start = (change: Pending) => {
    if (change.kind === "add" && !needsPassword) return void apply(change);
    setPending(change);
  };

  const confirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pending) return;
    const password = new FormData(event.currentTarget).get("password");
    void apply(pending, password ? String(password) : undefined);
  };

  return (
    <Panel
      title={t("account.twoStepVerification")}
      description={on ? t("account.signInWithYourPasskey") : t("account.addASecondStepSo")}
      action={
        <Switch
          label={t("account.twoStepVerification")}
          checked={on}
          disabled={busy || (compulsory && on)}
          onChange={(wanted) => start({ kind: wanted ? "add" : "off" })}
        />
      }
    >
      <SignInPath on={on} />

      {on ? (
        <div>
          {data.factors.map((factor) => (
            <Row key={factor.id}>
              <span className="min-w-0 wrap-anywhere">
                <b>{factor.label}</b>
                <span className="block text-muted">
                  {t("account.added")} {new Date(factor.createdAt).toLocaleDateString(locale())}
                </span>
              </span>
              <Button
                variant="danger"
                busy={busy}
                disabled={compulsory && data.factors.length === 1}
                onClick={() =>
                  start(
                    data.factors.length === 1
                      ? { kind: "off" }
                      : { kind: "remove", id: factor.id, label: factor.label },
                  )
                }
              >
                {t("account.remove")}
              </Button>
            </Row>
          ))}
        </div>
      ) : null}

      {pending ? (
        <form
          key={pending.kind}
          onSubmit={confirm}
          className="flex animate-rise flex-col gap-group rounded-panel bg-ground p-group"
        >
          <p className="font-semibold">
            {pending.kind === "add"
              ? t("account.enterYourPasswordToAdd")
              : pending.kind === "off"
                ? t("account.turningItOffRemovesYour")
                : t("account.remove2", { label: pending.label })}
          </p>
          {needsPassword ? (
            <PasswordField
              label={t("account.yourPassword")}
              name="password"
              autoComplete="current-password"
              required
              autoFocus
              className="max-w-sm"
            />
          ) : null}
          <div className="flex flex-wrap gap-near">
            <Button type="submit" variant="primary" busy={busy}>
              {pending.kind === "add"
                ? t("account.continue")
                : pending.kind === "off"
                  ? t("account.turnOff")
                  : t("account.removePasskey")}
            </Button>
            <Button busy={busy} onClick={() => setPending(undefined)}>
              {t("account.cancel")}
            </Button>
          </div>
        </form>
      ) : on ? (
        <span>
          <Button busy={busy} onClick={() => start({ kind: "add" })}>
            {t("account.addAnotherDevice")}
          </Button>
        </span>
      ) : null}
    </Panel>
  );
};
