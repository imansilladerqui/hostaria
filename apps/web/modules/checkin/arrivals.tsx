"use client";

import { Badge, type Column, IconButton, Panel, Switch, Table } from "@hostaria/design-system";
import Link from "next/link";
import { useT } from "@/lib/i18n";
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

const PROGRESS = {
  pending: "checkin.notDoneYet",
  sent: "checkin.linkSent",
  done: "checkin.completed",
} as const;
const TONE = { pending: "neutral", sent: "action", done: "occupied" } as const;

const OPTIONS = [
  {
    key: "enabled",
    label: "checkin.onlineCheckIn",
    help: "checkin.guestsGetALinkWith",
  },
  {
    key: "roomChoice",
    label: "checkin.guestsChooseTheirRoom",
    help: "checkin.amongTheFreeRoomsOf",
  },
] as const;

/** Who is arriving and how far their online check-in got. Managers turn it on here. */
export const Arrivals = ({
  data: { settings, canManage, stays, keys },
  busy,
  run,
  hotelId,
}: Screen<CheckinDesk> & { hotelId: string }) => {
  const t = useT();
  const columns: Column<Arrival>[] = [
    {
      key: "guest",
      header: t("checkin.guest"),
      value: (row) => row.guest,
      sortable: true,
      filter: "text",
    },
    {
      key: "checkIn",
      header: t("checkin.arrives"),
      value: (row) => row.checkIn,
      render: (row) => day(row.checkIn),
      sortable: true,
    },
    {
      key: "code",
      header: t("checkin.code"),
      value: (row) => row.code,
      render: (row) => <span className="whitespace-nowrap">{row.code}</span>,
      filter: "text",
    },
    { key: "room", header: t("checkin.room"), value: (row) => row.room, sortable: true },
    {
      key: "progress",
      header: t("checkin.checkIn"),
      value: (row) => t(PROGRESS[row.progress]),
      render: (row) => <Badge tone={TONE[row.progress]}>{t(PROGRESS[row.progress])}</Badge>,
      filter: "select",
    },
    { key: "travellers", header: t("checkin.travellers"), value: (row) => row.travellers || "" },
    { key: "time", header: t("checkin.arrivalTime"), value: (row) => row.arrivalTime ?? "" },
    {
      key: "actions",
      header: t("checkin.actions"),
      value: () => "",
      render: (row) => (
        <span className="flex gap-near">
          <IconButton
            as={Link}
            href={`/arrivals/${encodeURIComponent(hotelId)}/${row.bookingId}`}
            icon="open"
            label={t("checkin.checkInOf", { guest: row.guest })}
          />
          <IconButton
            icon="resend"
            label={t("checkin.emailTheCheckInLink", { guest: row.guest })}
            disabled={busy || !settings.enabled || !row.email || row.status !== "confirmed"}
            onClick={() =>
              run({
                path: `checkin/${row.bookingId}/link`,
                method: "POST",
                body: { send: true },
                done: t("checkin.linkSentTo", { email: row.email }),
              })
            }
          />
        </span>
      ),
    },
  ];

  return (
    <>
      <Panel
        title={t("checkin.settings")}
        description={canManage ? undefined : t("checkin.aManagerCanChangeThese")}
      >
        <ul className="flex flex-col gap-group">
          {OPTIONS.map((option) => (
            <li key={option.key} className="flex items-center justify-between gap-group">
              <span>
                <span className="block font-semibold">{t(option.label)}</span>
                <span className="block text-small text-muted">{t(option.help)}</span>
              </span>
              <Switch
                label={t(option.label)}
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
                    done: t("checkin.saved"),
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
          caption={t("checkin.arrivalsAndGuestsInThe")}
          columns={columns}
          rows={stays}
          rowKey={(row) => row.bookingId}
          pageSize={20}
          empty={t("checkin.noOneIsDueTo")}
        />
      </Panel>
    </>
  );
};
