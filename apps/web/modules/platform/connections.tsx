"use client";

import { Badge, ConfirmModal, IconButton, Panel, Row } from "@hostaria/design-system";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { locale } from "@/lib/locale";
import { browserName } from "./browserName";

type Connection = { id: string; createdAt: string; current: boolean };
export type Connections = {
  apps: (Connection & { clientName: string })[];
  sessions: (Connection & { userAgent: string })[];
};

const when = (value: string) => new Date(value).toLocaleString(locale());

/** What is about to be cut off. */
type Asking = { kind: "apps" | "sessions"; id: string; name: string };

/** Everything that can act as you right now. */
export const ConnectedAccess = ({
  data,
  onRevoke,
}: {
  data: Connections;
  onRevoke: (kind: "apps" | "sessions", id: string) => void;
}) => {
  const t = useT();
  const [asking, setAsking] = useState<Asking>();
  const signOut = asking?.kind === "sessions";
  return (
    <Panel
      title={t("account.whoHasAccessToYour")}
      description={t("account.everyBrowserTerminalOrAi")}
    >
      <div>
        {data.sessions.map((session) => {
          const name = browserName(session.userAgent);
          return (
            <Row key={session.id}>
              <span className="min-w-0">
                <b className="mr-near">{name}</b>
                {session.current ? <Badge tone="ok">{t("account.thisBrowser")}</Badge> : null}
                <span className="block text-muted">
                  {t("account.since")} {when(session.createdAt)}
                </span>
              </span>
              {session.current ? null : (
                <IconButton
                  icon="cancel"
                  tone="danger"
                  label={t("account.signOut", { name })}
                  onClick={() => setAsking({ kind: "sessions", id: session.id, name })}
                />
              )}
            </Row>
          );
        })}
        {data.apps.map((app) => (
          <Row key={app.id}>
            <span className="min-w-0 wrap-anywhere">
              <b className="mr-near">{app.clientName}</b>
              <Badge tone="action">{t("account.application")}</Badge>
              <span className="block text-muted">
                {t("account.authorizedOn")} {when(app.createdAt)}
              </span>
            </span>
            <IconButton
              icon="cancel"
              tone="danger"
              label={t("account.revokeAccessOf", { clientName: app.clientName })}
              onClick={() => setAsking({ kind: "apps", id: app.id, name: app.clientName })}
            />
          </Row>
        ))}
      </div>
      {data.apps.length === 0 ? (
        <p className="text-muted">{t("account.noTerminalOrAiAssistant")}</p>
      ) : null}
      {asking ? (
        <ConfirmModal
          title={
            signOut
              ? t("account.signOut2", { name: asking.name })
              : t("account.revokeAccessOf2", { name: asking.name })
          }
          description={signOut ? t("account.thatBrowserWillHaveTo") : t("account.itCanNoLongerAct")}
          confirm={signOut ? t("account.signOutBrowser") : t("account.revokeAccess")}
          onClose={() => setAsking(undefined)}
          onConfirm={() => {
            setAsking(undefined);
            onRevoke(asking.kind, asking.id);
          }}
        />
      ) : null}
    </Panel>
  );
};
