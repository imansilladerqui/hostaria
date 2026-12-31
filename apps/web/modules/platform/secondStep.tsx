"use client";

import { Button } from "@hostaria/design-system";
import { startAuthentication } from "@simplewebauthn/browser";
import { useState } from "react";
import { api } from "@/lib/api";
import { problem } from "@/lib/notice";

/** After the password: prove the passkey. */
export const SecondStep = ({
  onDone,
  onStartAgain,
}: {
  onDone: () => void;
  onStartAgain: () => void;
}) => {
  const [busy, setBusy] = useState(false);

  const prove = async () => {
    setBusy(true);
    try {
      const optionsJSON = await api<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
        "session/passkey/options",
        "POST",
      );
      const response = await startAuthentication({ optionsJSON });
      await api("session/passkey", "POST", { response });
      onDone();
    } catch (cause) {
      problem(cause);
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p>One more step: confirm it is you with your fingerprint, face or device PIN.</p>
      <Button variant="primary" disabled={busy} onClick={prove}>
        {busy ? "Waiting for your passkey…" : "Use your passkey"}
      </Button>
      <button type="button" className="cursor-pointer text-muted underline" onClick={onStartAgain}>
        Start again
      </button>
    </div>
  );
};
