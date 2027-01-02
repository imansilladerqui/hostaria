"use client";

import { Badge, ConfirmModal, IconButton, Panel, Row } from "@hostaria/design-system";
import { useState } from "react";
import { browserName } from "./browserName";

type Connection = { id: string; createdAt: string; current: boolean };
export type Connections = {
  apps: (Connection & { clientName: string })[];
  sessions: (Connection & { userAgent: string })[];
};

const when = (value: string) => new Date(value).toLocaleString("en-GB");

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
  const [asking, setAsking] = useState<Asking>();
  const signOut = asking?.kind === "sessions";
  return (
    <Panel
      title="Who has access to your account"
      description="Every browser, terminal or AI assistant that can use it right now."
    >
      <div>
        {data.sessions.map((session) => {
          const name = browserName(session.userAgent);
          return (
            <Row key={session.id}>
              <span className="min-w-0">
                <b className="mr-near">{name}</b>
                {session.current ? <Badge tone="ok">This browser</Badge> : null}
                <span className="block text-muted">Since {when(session.createdAt)}</span>
              </span>
              {session.current ? null : (
                <IconButton
                  icon="cancel"
                  tone="danger"
                  label={`Sign out ${name}`}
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
              <Badge tone="action">Application</Badge>
              <span className="block text-muted">Authorized on {when(app.createdAt)}</span>
            </span>
            <IconButton
              icon="cancel"
              tone="danger"
              label={`Revoke access of ${app.clientName}`}
              onClick={() => setAsking({ kind: "apps", id: app.id, name: app.clientName })}
            />
          </Row>
        ))}
      </div>
      {data.apps.length === 0 ? (
        <p className="text-muted">
          No terminal or AI assistant is connected. If you connect one, you can remove its access
          here.
        </p>
      ) : null}
      {asking ? (
        <ConfirmModal
          title={signOut ? `Sign out ${asking.name}?` : `Revoke access of ${asking.name}?`}
          description={
            signOut
              ? "That browser will have to sign in again."
              : "It can no longer act as you until you connect it again."
          }
          confirm={signOut ? "Sign out browser" : "Revoke access"}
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
