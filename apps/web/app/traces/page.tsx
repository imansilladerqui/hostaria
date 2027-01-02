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
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { Budgets } from "@/modules/assistant/budgets";
import { seconds, type Trace, tokensOf, toolsOf } from "@/modules/assistant/trace";
import { TraceSteps } from "@/modules/assistant/traceSteps";

const OUTCOMES = {
  answered: "Answered",
  refused: "Refused",
  tooManySteps: "Too many steps",
  failed: "Failed",
};

/** What the AI did for each answer, across hotels. The server gives it to administrators only. */
const TracesPage = () => {
  const me = useData<User>("me");
  const traces = useData<Trace[]>("assistant/traces");
  const [shown, setShown] = useState<Trace>();

  if (!me.data || !traces.data) return <Loading error={me.error ?? traces.error} />;

  const columns: Column<Trace>[] = [
    {
      key: "when",
      header: "When",
      value: (trace) => new Date(trace.createdAt),
      render: (trace) => new Date(trace.createdAt).toLocaleString("en-GB"),
      sortable: true,
      filter: "range",
    },
    {
      key: "hotel",
      header: "Hotel",
      value: (trace) => trace.hotel,
      sortable: true,
      filter: "select",
    },
    {
      key: "who",
      header: "Who",
      value: (trace) => trace.person ?? "Guest",
      sortable: true,
      filter: "text",
    },
    {
      key: "outcome",
      header: "Outcome",
      value: (trace) => OUTCOMES[trace.outcome],
      render: (trace) => (
        <Badge tone={trace.outcome === "answered" ? "ok" : "neutral"}>
          {OUTCOMES[trace.outcome]}
        </Badge>
      ),
      filter: "select",
    },
    { key: "tools", header: "Tools", value: toolsOf },
    {
      key: "time",
      header: "Time",
      value: (trace) => trace.ms,
      render: (trace) => seconds(trace.ms),
      sortable: true,
    },
    { key: "tokens", header: "Tokens", value: tokensOf, sortable: true },
    {
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (trace) => (
        <IconButton
          icon="view"
          label={`See the steps of ${new Date(trace.createdAt).toLocaleString("en-GB")}`}
          onClick={() => setShown(trace)}
        />
      ),
    },
  ];

  return (
    <Shell user={me.data} title="AI usage" wide>
      <Budgets />
      <Panel description="The latest 200 answers, kept 90 days. What was said is not recorded.">
        <Table
          caption="AI traces"
          columns={columns}
          rows={traces.data}
          rowKey={(trace) => trace.id}
          pageSize={20}
        />
      </Panel>
      {shown ? (
        <Modal title="Steps of this answer" onClose={() => setShown(undefined)}>
          <TraceSteps trace={shown} />
        </Modal>
      ) : null}
    </Shell>
  );
};

export default TracesPage;
