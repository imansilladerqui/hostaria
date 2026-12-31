"use client";

import { Badge, Button, Loading, Panel } from "@hostaria/design-system";
import { useState } from "react";
import { api, type User } from "@/lib/api";
import { problem } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { describeEntry, type Entry } from "@/modules/activity/describe";

const PAGE = 50;
const CHANNELS = { ui: "Screen", ai: "AI", cli: "Terminal" };

/** Administrators read everyone's actions; anyone else, their own. */
const Log = ({ user }: { user: User }) => {
  const first = useData<Entry[]>(user.isAdmin ? "activity/all" : "activity");
  const [older, setOlder] = useState<Entry[]>([]);
  const [ended, setEnded] = useState(false);

  if (!first.data) return <Loading error={first.error} />;
  const entries = [...first.data, ...older];
  // Only the full log comes in pages.
  const more = user.isAdmin && !ended && first.data.length === PAGE;

  const loadOlder = async () => {
    const last = entries.at(-1);
    if (!last) return;
    try {
      const next = await api<Entry[]>(`activity/all?before=${encodeURIComponent(last.createdAt)}`);
      setOlder((current) => [...current, ...next]);
      setEnded(next.length < PAGE);
    } catch (cause) {
      problem(cause);
    }
  };

  return (
    <Shell user={user} title="Activity log">
      <Panel title={user.isAdmin ? "Everything everyone has done" : "What you have done"}>
        {entries.length === 0 ? <p className="text-muted">Nothing has happened yet.</p> : null}
        {entries.length > 0 ? (
          <div>
            <table className="w-full border-collapse text-left">
              <thead className="max-md:sr-only">
                <tr className="border-b border-line text-muted">
                  <th className="py-2 pr-4 font-medium">When</th>
                  <th className="py-2 pr-4 font-medium">Who</th>
                  <th className="py-2 pr-4 font-medium">What</th>
                  <th className="py-2 font-medium">From</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="border-b border-line align-top last:border-b-0 max-md:flex max-md:flex-col max-md:gap-1 max-md:py-3"
                  >
                    <td className="md:py-3 md:pr-4 whitespace-nowrap text-muted">
                      {new Date(entry.createdAt).toLocaleString("en-GB")}
                    </td>
                    <td className="md:py-3 md:pr-4 font-semibold wrap-anywhere">
                      {entry.actorName}
                    </td>
                    <td className="md:py-3 md:pr-4 wrap-anywhere">{describeEntry(entry)}</td>
                    <td className="md:py-3">
                      <Badge tone={entry.channel === "ai" ? "action" : "neutral"}>
                        {CHANNELS[entry.channel]}
                      </Badge>
                      {entry.clientName ? (
                        <span className="block text-muted">{entry.clientName}</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {more ? (
          <span>
            <Button onClick={loadOlder}>Show older</Button>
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
