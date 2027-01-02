"use client";

import { AiNote, AuthCard, Button, toast } from "@hostaria/design-system";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api, type User } from "@/lib/api";
import { problem } from "@/lib/notice";
import { LoginForm } from "@/modules/platform/loginForm";

type Details = { clientName: string; redirectHost: string; usesAi: boolean; verified: boolean };

const ConnectPage = () => {
  const { uid } = useParams<{ uid: string }>();
  const [details, setDetails] = useState<Details>();
  const [user, setUser] = useState<User | null>();
  const [expired, setExpired] = useState(false);

  const loadUser = useCallback(async () => {
    try {
      setUser(await api<User>("me"));
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setUser(null);
      else toast.error("Could not check your session");
    }
  }, []);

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
    <AuthCard heading="Connect an application">
      {expired ? <p>This request has expired. Start again from the application.</p> : null}
      {details && user === null ? (
        <>
          <p>Sign in to decide whether to let it in.</p>
          <LoginForm onDone={loadUser} />
        </>
      ) : null}
      {details && user ? (
        <div className="flex flex-col gap-group">
          <p className="wrap-anywhere">
            <b>{details.clientName}</b> wants to sign in as <b>{user.name}</b> ({user.email}).
          </p>
          {details.verified ? null : (
            <p className="rounded-panel border border-line bg-ground p-item">
              The application chose that name itself: hostar.ia has not checked it.
            </p>
          )}
          {details.usesAi ? (
            <AiNote>
              It is an AI assistant: it can see who you are and propose changes, which only apply if
              you confirm them here.
            </AiNote>
          ) : (
            <p className="text-muted">
              It can see who you are, change your name and view or revoke your access.
            </p>
          )}
          <p className="text-small text-muted">
            The answer goes back to <b>{details.redirectHost}</b>. Allow it only if you have just
            asked for this connection.
          </p>
          <Button variant="primary" onClick={() => answer("approve")}>
            Allow access
          </Button>
          <Button onClick={() => answer("deny")}>Do not allow</Button>
        </div>
      ) : null}
    </AuthCard>
  );
};

export default ConnectPage;
