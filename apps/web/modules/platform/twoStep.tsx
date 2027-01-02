"use client";

import { Button, Panel, PasswordField, Row, Switch } from "@hostaria/design-system";
import { startRegistration } from "@simplewebauthn/browser";
import { type FormEvent, useState } from "react";
import { api } from "@/lib/api";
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
        ? "Passkey added"
        : change.kind === "off"
          ? "Two-step verification is off"
          : "Passkey removed",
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
      title="Two-step verification"
      description={
        on
          ? "Sign in with your passkey alone. With your password, the passkey is asked too."
          : "Add a second step so that your password alone is not enough."
      }
      action={
        <Switch
          label="Two-step verification"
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
                  Added {new Date(factor.createdAt).toLocaleDateString("en-GB")}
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
                Remove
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
              ? "Enter your password to add a passkey."
              : pending.kind === "off"
                ? "Turning it off removes your passkeys from this account."
                : `Remove “${pending.label}”?`}
          </p>
          {needsPassword ? (
            <PasswordField
              label="Your password"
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
                ? "Continue"
                : pending.kind === "off"
                  ? "Turn off"
                  : "Remove passkey"}
            </Button>
            <Button busy={busy} onClick={() => setPending(undefined)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : on ? (
        <span>
          <Button busy={busy} onClick={() => start({ kind: "add" })}>
            Add another device
          </Button>
        </span>
      ) : null}
    </Panel>
  );
};
