"use client";

import { Badge, type Column, IconButton, Panel, Switch, Table } from "@hostaria/design-system";
import Link from "next/link";
import { day } from "@/modules/hotels/desk";
import type { Screen } from "@/modules/hotels/hotelScreen";
import { Appearance, type Settings } from "./appearance";
import { type ApiKey, Website } from "./website";

type Arrival = {
  bookingId: string;
  guest: string;
  code: string;
  email: string | null;
  room: string;
  checkIn: string;
  status: "confirmed" | "checked_in";
  progress: "pending" | "sent" | "done";
  travellers: number;
  arrivalTime: string | null;
};

export type CheckinDesk = {
  name: string;
  hotelId: string;
  canManage: boolean;
  keys: ApiKey[];
  settings: Settings;
  stays: Arrival[];
};

const PROGRESS = { pending: "Not done yet", sent: "Link sent", done: "Completed" } as const;
const TONE = { pending: "neutral", sent: "action", done: "occupied" } as const;

const OPTIONS = [
  {
    key: "enabled",
    label: "Online check-in",
    help: "Guests get a link with their confirmation and two days before arriving.",
  },
  {
    key: "roomChoice",
    label: "Guests choose their room",
    help: "Among the free rooms of the category and price they booked.",
  },
] as const;

/** Who is arriving and how far their online check-in got. Managers turn it on here. */
export const Arrivals = ({
  data: { settings, canManage, stays, keys },
  busy,
  run,
  hotelId,
}: Screen<CheckinDesk> & { hotelId: string }) => {
  const columns: Column<Arrival>[] = [
    { key: "guest", header: "Guest", value: (row) => row.guest, sortable: true, filter: "text" },
    {
      key: "checkIn",
      header: "Arrives",
      value: (row) => row.checkIn,
      render: (row) => day(row.checkIn),
      sortable: true,
    },
    {
      key: "code",
      header: "Code",
      value: (row) => row.code,
      render: (row) => <span className="whitespace-nowrap">{row.code}</span>,
      filter: "text",
    },
    { key: "room", header: "Room", value: (row) => row.room, sortable: true },
    {
      key: "progress",
      header: "Check-in",
      value: (row) => PROGRESS[row.progress],
      render: (row) => <Badge tone={TONE[row.progress]}>{PROGRESS[row.progress]}</Badge>,
      filter: "select",
    },
    { key: "travellers", header: "Travellers", value: (row) => row.travellers || "" },
    { key: "time", header: "Arrival time", value: (row) => row.arrivalTime ?? "" },
    {
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (row) => (
        <span className="flex gap-near">
          <IconButton
            as={Link}
            href={`/arrivals/${encodeURIComponent(hotelId)}/${row.bookingId}`}
            icon="open"
            label={`Check-in of ${row.guest}`}
          />
          <IconButton
            icon="resend"
            label={`Email the check-in link to ${row.guest}`}
            disabled={busy || !settings.enabled || !row.email || row.status !== "confirmed"}
            onClick={() =>
              run({
                path: `checkin/${row.bookingId}/link`,
                method: "POST",
                body: { send: true },
                done: `Link sent to ${row.email}`,
              })
            }
          />
        </span>
      ),
    },
  ];

  return (
    <>
      <Panel title="Settings" description={canManage ? undefined : "A manager can change these."}>
        <ul className="flex flex-col gap-group">
          {OPTIONS.map((option) => (
            <li key={option.key} className="flex items-center justify-between gap-group">
              <span>
                <span className="block font-semibold">{option.label}</span>
                <span className="block text-small text-muted">{option.help}</span>
              </span>
              <Switch
                label={option.label}
                checked={settings[option.key]}
                disabled={!canManage || busy}
                onChange={(checked) =>
                  run({
                    path: "checkin/settings",
                    method: "PUT",
                    body: {
                      enabled: settings.enabled,
                      roomChoice: settings.roomChoice,
                      color: settings.color,
                      [option.key]: checked,
                    },
                    done: "Saved",
                  })
                }
              />
            </li>
          ))}
        </ul>
      </Panel>
      {canManage ? (
        <>
          <Appearance settings={settings} busy={busy} run={run} />
          <Website hotelId={hotelId} keys={keys} busy={busy} run={run} />
        </>
      ) : null}
      <Panel>
        <Table
          caption="Arrivals and guests in the house"
          columns={columns}
          rows={stays}
          rowKey={(row) => row.bookingId}
          pageSize={20}
          empty="No one is due to arrive."
        />
      </Panel>
    </>
  );
};
