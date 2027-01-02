"use client";

import {
  Badge,
  type Column,
  IconButton,
  Loading,
  Modal,
  Panel,
  Table,
} from "@hostaria/design-system";
import { useState } from "react";
import type { User } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { locale } from "@/lib/locale";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { Budgets } from "@/modules/assistant/budgets";
import { seconds, type Trace, tokensOf, toolsOf } from "@/modules/assistant/trace";
import { TraceSteps } from "@/modules/assistant/traceSteps";

const OUTCOMES = {
  answered: "assistant.answered",
  refused: "assistant.refused",
  tooManySteps: "assistant.tooManySteps",
  failed: "assistant.failed",
} as const;

/** What the AI did for each answer, across hotels. The server gives it to administrators only. */
const TracesPage = () => {
  const t = useT();
  const me = useData<User>("me");
  const traces = useData<Trace[]>("assistant/traces");
  const [shown, setShown] = useState<Trace>();

  if (!me.data || !traces.data) return <Loading error={me.error ?? traces.error} />;

  const columns: Column<Trace>[] = [
    {
      key: "when",
      header: t("assistant.when"),
      value: (trace) => new Date(trace.createdAt),
      render: (trace) => new Date(trace.createdAt).toLocaleString(locale()),
      sortable: true,
      filter: "range",
    },
    {
      key: "hotel",
      header: t("assistant.hotel"),
      value: (trace) => trace.hotel,
      sortable: true,
      filter: "select",
    },
    {
      key: "who",
      header: t("assistant.who"),
      value: (trace) => trace.person ?? t("assistant.guest"),
      sortable: true,
      filter: "text",
    },
    {
      key: "outcome",
      header: t("assistant.outcome"),
      value: (trace) => t(OUTCOMES[trace.outcome]),
      render: (trace) => (
        <Badge tone={trace.outcome === "answered" ? "ok" : "neutral"}>
          {t(OUTCOMES[trace.outcome])}
        </Badge>
      ),
      filter: "select",
    },
    { key: "tools", header: t("assistant.tools"), value: toolsOf },
    {
      key: "time",
      header: t("assistant.time"),
      value: (trace) => trace.ms,
      render: (trace) => seconds(trace.ms),
      sortable: true,
    },
    { key: "tokens", header: t("assistant.tokens"), value: tokensOf, sortable: true },
    {
      key: "actions",
      header: t("assistant.actions"),
      value: () => "",
      render: (trace) => (
        <IconButton
          icon="view"
          label={t("assistant.seeTheStepsOf", {
            value: new Date(trace.createdAt).toLocaleString(locale()),
          })}
          onClick={() => setShown(trace)}
        />
      ),
    },
  ];

  return (
    <Shell user={me.data} title={t("assistant.aiUsage")} wide>
      <Budgets />
      <Panel description={t("assistant.theLatest200AnswersKept")}>
        <Table
          caption={t("assistant.aiTraces")}
          columns={columns}
          rows={traces.data}
          rowKey={(trace) => trace.id}
          pageSize={20}
        />
      </Panel>
      {shown ? (
        <Modal title={t("assistant.stepsOfThisAnswer")} onClose={() => setShown(undefined)}>
          <TraceSteps trace={shown} />
        </Modal>
      ) : null}
    </Shell>
  );
};

export default TracesPage;
