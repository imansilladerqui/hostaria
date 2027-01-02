"use client";

import { Button } from "@hostaria/design-system";
import { startAuthentication } from "@simplewebauthn/browser";
import { useState } from "react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { problem } from "@/lib/notice";

/** After the password: prove the passkey. */
export const SecondStep = ({
  onDone,
  onStartAgain,
}: {
  onDone: () => void;
  onStartAgain: () => void;
}) => {
  const t = useT();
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
    <div className="flex flex-col gap-item">
      <p>{t("auth.oneMoreStepConfirmIt")}</p>
      <Button variant="primary" busy={busy} onClick={prove}>
        {busy ? t("auth.waitingForYourPasskey") : t("auth.useYourPasskey")}
      </Button>
      <button type="button" className="cursor-pointer text-muted underline" onClick={onStartAgain}>
        {t("auth.startAgain")}
      </button>
    </div>
  );
};
