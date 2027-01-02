"use client";

import { AiNote, AuthCard, Button, toast } from "@hostaria/design-system";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api, type User } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { problem } from "@/lib/notice";
import { LoginForm } from "@/modules/platform/loginForm";

type Details = { clientName: string; redirectHost: string; usesAi: boolean; verified: boolean };

const ConnectPage = () => {
  const t = useT();
  const { uid } = useParams<{ uid: string }>();
  const [details, setDetails] = useState<Details>();
  const [user, setUser] = useState<User | null>();
  const [expired, setExpired] = useState(false);

  const loadUser = useCallback(async () => {
    try {
      setUser(await api<User>("me"));
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setUser(null);
      else toast.error(t("auth.couldNotCheckYourSession"));
    }
  }, [t]);

  useEffect(() => {
    api<Details>(`interaction/${encodeURIComponent(uid)}/details`)
      .then(setDetails)
      .catch(() => setExpired(true));
    void loadUser();
  }, [uid, loadUser]);

  const answer = async (decision: "approve" | "deny") => {
    try {
      const { redirectTo } = await api<{ redirectTo: string }>(
        `interaction/${encodeURIComponent(uid)}/${decision}`,
        "POST",
      );
      window.location.assign(redirectTo);
    } catch (cause) {
      problem(cause);
    }
  };

  return (
    <AuthCard heading={t("auth.connectAnApplication")}>
      {expired ? <p>{t("auth.thisRequestHasExpiredStart")}</p> : null}
      {details && user === null ? (
        <>
          <p>{t("auth.signInToDecideWhether")}</p>
          <LoginForm onDone={loadUser} />
        </>
      ) : null}
      {details && user ? (
        <div className="flex flex-col gap-group">
          <p className="wrap-anywhere">
            <b>{details.clientName}</b> {t("auth.wantsToSignInAs")} <b>{user.name}</b> ({user.email}
            ).
          </p>
          {details.verified ? null : (
            <p className="rounded-panel border border-line bg-ground p-item">
              {t("auth.theApplicationChoseThatName")}
            </p>
          )}
          {details.usesAi ? (
            <AiNote>{t("auth.itIsAnAiAssistant")}</AiNote>
          ) : (
            <p className="text-muted">{t("auth.itCanSeeWhoYou")}</p>
          )}
          <p className="text-small text-muted">
            {t("auth.theAnswerGoesBackTo")} <b>{details.redirectHost}</b>
            {t("auth.allowItOnlyIfYou")}
          </p>
          <Button variant="primary" onClick={() => answer("approve")}>
            {t("auth.allowAccess")}
          </Button>
          <Button onClick={() => answer("deny")}>{t("auth.doNotAllow")}</Button>
        </div>
      ) : null}
    </AuthCard>
  );
};

export default ConnectPage;
