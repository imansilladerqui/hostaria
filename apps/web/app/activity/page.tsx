"use client";

import { useTranslations } from "next-intl";
import type { T } from "@/lib/i18n";
import { locale } from "@/lib/locale";

type Translations = ReturnType<typeof useTranslations>;

import { Badge, Button, type Column, Loading, Panel, Table } from "@hostaria/design-system";
import { useState } from "react";
import { api, type User } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { problem } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { describeEntry, type Entry } from "@/modules/activity/describe";

const PAGE = 50;
const CHANNELS = { ui: "activity.screen", ai: "activity.ai", cli: "activity.terminal" } as const;

const columnsOf = (t: T, translations: Translations): Column<Entry>[] => [
  {
    key: "when",
    header: t("activity.when"),
    value: (entry) => new Date(entry.createdAt),
    render: (entry) => (
      <span className="whitespace-nowrap text-muted tabular-nums">
        {new Date(entry.createdAt).toLocaleString(locale())}
      </span>
    ),
    sortable: true,
    filter: "range",
  },
  {
    key: "who",
    header: t("activity.who"),
    value: (entry) => entry.actorName,
    render: (entry) => <b>{entry.actorName}</b>,
    sortable: true,
    filter: "text",
  },
  {
    key: "what",
    header: t("activity.what"),
    value: (entry) => entry.action,
    render: (entry) => describeEntry(entry, translations),
  },
  {
    key: "channel",
    header: t("activity.channel"),
    value: (entry) => t(CHANNELS[entry.channel]),
    render: (entry) => (
      <>
        <Badge tone={entry.channel === "ai" ? "action" : "neutral"}>
          {t(CHANNELS[entry.channel])}
        </Badge>
        {entry.clientName ? <span className="block text-muted">{entry.clientName}</span> : null}
      </>
    ),
    filter: "select",
  },
];

/** Administrators read everything; a manager, their hotels too; anyone else, their own. */
const Log = ({ user }: { user: User }) => {
  const t = useT();
  const translations = useTranslations();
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
    <Shell user={user} title={t("activity.activity")} wide>
      <Panel>
        <Table
          caption={t("activity.activity")}
          columns={columnsOf(t, translations)}
          rows={entries}
          rowKey={(entry) => entry.id}
          empty={t("activity.nothingHasHappenedYet")}
          // The server already sends it in parts: "Show older" adds to what is on screen.
          pageSize={Number.MAX_SAFE_INTEGER}
        />
        {more ? <p className="text-muted">{t("activity.sortingAndFiltersCoverThe")}</p> : null}
        {more ? (
          <span>
            <Button busy={loading} onClick={loadOlder}>
              {loading ? t("activity.loading") : t("activity.showOlder")}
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
