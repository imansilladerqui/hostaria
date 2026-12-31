"use client";

import { Badge, Button, Panel, Row } from "@hostaria/design-system";
import { browserName } from "./browserName";

type Connection = { id: string; createdAt: string; current: boolean };
export type Connections = {
  apps: (Connection & { clientName: string })[];
  sessions: (Connection & { userAgent: string })[];
};

const when = (value: string) => new Date(value).toLocaleString("en-GB");

/** Everything that can act as you right now. */
export const ConnectedAccess = ({
  data,
  onRevoke,
}: {
  data: Connections;
  onRevoke: (kind: "apps" | "sessions", id: string) => void;
}) => (
  <Panel
    title="Who has access to your account"
    description="Every browser, terminal or AI assistant that can use it right now."
  >
    <div>
      {data.sessions.map((session) => (
        <Row key={session.id}>
          <span className="min-w-0">
            <b className="mr-2">{browserName(session.userAgent)}</b>
            {session.current ? <Badge tone="ok">This browser</Badge> : null}
            <span className="block text-muted">Since {when(session.createdAt)}</span>
          </span>
          {session.current ? null : (
            <Button variant="danger" onClick={() => onRevoke("sessions", session.id)}>
              Sign it out
            </Button>
          )}
        </Row>
      ))}
      {data.apps.map((app) => (
        <Row key={app.id}>
          <span className="min-w-0 wrap-anywhere">
            <b className="mr-2">{app.clientName}</b>
            <Badge tone="action">Application</Badge>
            <span className="block text-muted">Authorized on {when(app.createdAt)}</span>
          </span>
          <Button variant="danger" onClick={() => onRevoke("apps", app.id)}>
            Revoke access
          </Button>
        </Row>
      ))}
    </div>
    {data.apps.length === 0 ? (
      <p className="text-muted">
        No terminal or AI assistant is connected. If you connect one, you can remove its access
        here.
      </p>
    ) : null}
  </Panel>
);
