"use client";

import {
  Button,
  type Column,
  IconButton,
  Modal,
  Panel,
  Switch,
  Table,
  TextField,
} from "@hostaria/design-system";
import { type FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { problem, success } from "@/lib/notice";
import { useData } from "@/lib/useData";
import { Waiting } from "@/lib/waiting";

type Month = {
  defaultUsd: number;
  hotels: {
    hotelId: string;
    enabled: boolean;
    answers: number;
    spentUsd: number;
    limitUsd: number;
  }[];
};
type Row = Month["hotels"][number] & { hotel: string };

const usd = (amount: number, digits = 2) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);

/** What each hotel spent on the AI this month, and where it stops. */
export const Budgets = () => {
  const month = useData<Month>("assistant/budgets");
  const hotels = useData<{ id: string; name: string }[]>("hotels");
  const [editing, setEditing] = useState<Row>();
  const [busy, setBusy] = useState(false);

  const rows: Row[] = (hotels.data ?? []).map(({ id, name }) => ({
    hotel: name,
    hotelId: id,
    enabled: true,
    answers: 0,
    spentUsd: 0,
    limitUsd: month.data?.defaultUsd ?? 0,
    ...month.data?.hotels.find((each) => each.hotelId === id),
  }));

  const change = async (hotelId: string, body: object, done: string) => {
    setBusy(true);
    try {
      await api(`assistant/budgets/${hotelId}`, "PUT", body);
      success(done);
      setEditing(undefined);
      await month.reload();
    } catch (cause) {
      problem(cause);
    }
    setBusy(false);
  };

  const save = (event: FormEvent<HTMLFormElement>, hotelId: string) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    void change(hotelId, fields, "Limit saved");
  };

  const columns: Column<Row>[] = [
    { key: "hotel", header: "Hotel", value: (row) => row.hotel, sortable: true, filter: "text" },
    {
      key: "ai",
      header: "Assistant",
      value: (row) => (row.enabled ? "On" : "Off"),
      render: (row) => (
        <Switch
          checked={row.enabled}
          label={`AI of ${row.hotel}`}
          disabled={busy}
          onChange={(enabled) =>
            change(row.hotelId, { enabled }, enabled ? "AI turned on" : "AI turned off")
          }
        />
      ),
      filter: "select",
    },
    { key: "answers", header: "Answers", value: (row) => row.answers, sortable: true },
    {
      key: "spent",
      header: "Spent",
      value: (row) => row.spentUsd,
      // Fractions of a cent matter at these prices.
      render: (row) => usd(row.spentUsd, 4),
      sortable: true,
    },
    {
      key: "limit",
      header: "Monthly limit",
      value: (row) => row.limitUsd,
      render: (row) => usd(row.limitUsd),
    },
    {
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (row) => (
        <IconButton
          icon="open"
          label={`Change limit of ${row.hotel}`}
          onClick={() => setEditing(row)}
        />
      ),
    },
  ];

  return (
    <>
      <Panel
        title="This month"
        description="Estimated from tokens. Chats stop when the AI is off, or at the limit until next month."
      >
        {month.data ? (
          <Table
            caption="AI spending this month"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.hotelId}
            pageSize={10}
          />
        ) : (
          <Waiting error={month.error} />
        )}
      </Panel>
      {editing ? (
        <Modal title={`AI limit of ${editing.hotel}`} onClose={() => setEditing(undefined)}>
          <form className="grid gap-group" onSubmit={(event) => save(event, editing.hotelId)}>
            <TextField
              label="Dollars per month"
              name="limitUsd"
              type="number"
              inputMode="decimal"
              autoComplete="off"
              min={0}
              max={1000}
              step="0.01"
              defaultValue={editing.limitUsd}
              required
            />
            <Button type="submit" variant="primary" busy={busy} className="justify-self-end">
              Save limit
            </Button>
          </form>
        </Modal>
      ) : null}
    </>
  );
};
