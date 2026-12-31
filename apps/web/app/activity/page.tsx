"use client";

import { Badge, Button, type Column, Loading, Panel, Table } from "@hostaria/design-system";
import { useState } from "react";
import { api, type User } from "@/lib/api";
import { problem } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { describeEntry, type Entry } from "@/modules/activity/describe";

const PAGE = 50;
const CHANNELS = { ui: "Screen", ai: "AI", cli: "Terminal" };

const COLUMNS: Column<Entry>[] = [
  {
    key: "when",
    header: "When",
    value: (entry) => new Date(entry.createdAt),
    render: (entry) => (
      <span className="whitespace-nowrap text-muted tabular-nums">
        {new Date(entry.createdAt).toLocaleString("en-GB")}
      </span>
    ),
    sortable: true,
    filter: "range",
  },
  {
    key: "who",
    header: "Who",
    value: (entry) => entry.actorName,
    render: (entry) => <b>{entry.actorName}</b>,
    sortable: true,
    filter: "text",
  },
  { key: "what", header: "What", value: (entry) => entry.action, render: describeEntry },
  {
    key: "channel",
    header: "Channel",
    value: (entry) => CHANNELS[entry.channel],
    render: (entry) => (
      <>
        <Badge tone={entry.channel === "ai" ? "action" : "neutral"}>
          {CHANNELS[entry.channel]}
        </Badge>
        {entry.clientName ? <span className="block text-muted">{entry.clientName}</span> : null}
      </>
    ),
    filter: "select",
  },
];

/** Administrators read everything; a manager, their hotels too; anyone else, their own. */
const Log = ({ user }: { user: User }) => {
  const source = user.isAdmin ? "activity/all" : "activity";
  const first = useData<Entry[]>(source);
  const [older, setOlder] = useState<Entry[]>([]);
  const [ended, setEnded] = useState(false);
  const [loading, setLoading] = useState(false);

  if (!first.data) return <Loading error={first.error} />;
  const entries = [...first.data, ...older];
  const more = !ended && first.data.length === PAGE;

  const loadOlder = async () => {
    const last = entries.at(-1);
    if (!last) return;
    setLoading(true);
    try {
      const next = await api<Entry[]>(`${source}?before=${encodeURIComponent(last.createdAt)}`);
      setOlder((current) => [...current, ...next]);
      setEnded(next.length < PAGE);
    } catch (cause) {
      problem(cause);
    }
    setLoading(false);
  };

  return (
    <Shell user={user} title="Activity" wide>
      <Panel>
        <Table
          caption="Activity"
          columns={COLUMNS}
          rows={entries}
          rowKey={(entry) => entry.id}
          empty="Nothing has happened yet."
          // The server already sends it in parts: "Show older" adds to what is on screen.
          pageSize={Number.MAX_SAFE_INTEGER}
        />
        {more ? (
          <p className="text-muted">Sorting and filters cover the entries loaded so far.</p>
        ) : null}
        {more ? (
          <span>
            <Button disabled={loading} onClick={loadOlder}>
              {loading ? "Loading…" : "Show older"}
            </Button>
          </span>
        ) : null}
      </Panel>
    </Shell>
  );
};

const ActivityPage = () => {
  const me = useData<User>("me");
  if (!me.data) return <Loading error={me.error} />;
  return <Log user={me.data} />;
};

export default ActivityPage;
