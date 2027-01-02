"use client";

import { Bars, type Column, Loading, Metric, Panel, Table } from "@hostaria/design-system";
import Link from "next/link";
import type { User } from "@/lib/api";
import type { T } from "@/lib/i18n";
import { useT } from "@/lib/i18n";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { AddHotel } from "./addHotel";
import { shortDay, versus } from "./figures";
import { money } from "./inventory";

type Hotel = {
  id: string;
  name: string;
  city: string;
  currency: string;
  rooms: number;
  team: number;
  guests: number;
  bookings: number;
  taken: number;
  newGuests: number;
  collected: number;
};
type Day = { guests: number; bookings: number; collected: Record<string, number> };
type Overview = { hotels: Hotel[]; days: Day[]; newHotels: number };

const percent = (taken: number, rooms: number) => (rooms ? Math.round((taken / rooms) * 100) : 0);
const columnsOf = (t: T): Column<Hotel>[] => [
  {
    key: "name",
    header: t("hotels.hotel"),
    value: (row) => row.name,
    render: (row) => (
      <Link href={`/hotels/${row.id}`} className="font-semibold text-action-ink hover:underline">
        {row.name}
      </Link>
    ),
    sortable: true,
    filter: "text",
  },
  {
    key: "city",
    header: t("hotels.city"),
    value: (row) => row.city,
    sortable: true,
    filter: "select",
  },
  {
    key: "collected",
    header: t("hotels.collectedToday"),
    value: (row) => row.collected,
    render: (row) => money(row.collected, row.currency),
    sortable: true,
  },
  {
    key: "newGuests",
    header: t("hotels.newGuests"),
    value: (row) => row.newGuests,
    sortable: true,
  },
  { key: "guests", header: t("hotels.guests"), value: (row) => row.guests, sortable: true },
  { key: "rooms", header: t("hotels.rooms"), value: (row) => row.rooms, sortable: true },
  {
    key: "occupancy",
    header: t("hotels.occupancy"),
    value: (row) => percent(row.taken, row.rooms),
    render: (row) => `${percent(row.taken, row.rooms)}%`,
    sortable: true,
  },
  { key: "team", header: t("hotels.team"), value: (row) => row.team, sortable: true },
];

/** The state and growth of the whole platform, for its administrators. */
export const PlatformDashboard = ({ user }: { user: User }) => {
  const t = useT();
  const { data, error, reload } = useData<Overview>("overview");
  if (!data) return <Loading error={error} />;
  const { hotels, days, newHotels } = data;
  const sum = (key: "rooms" | "taken" | "guests" | "bookings") =>
    hotels.reduce((total, hotel) => total + hotel[key], 0);
  const at = days.map((day, index) => ({
    ...day,
    label: shortDay(new Date(Date.now() - (days.length - 1 - index) * 86_400_000)),
  }));
  const [yesterday, today] = [at.at(-2) as Day, at.at(-1) as Day];
  const series = (of: (day: Day) => number, say?: (value: number) => string) =>
    at.map((day) => ({ label: day.label, value: of(day), shown: say?.(of(day)) }));
  // Money of different currencies is never added together.
  const currencies = [...new Set(hotels.map((hotel) => hotel.currency))];

  return (
    <Shell user={user} title={t("hotels.hello", { name: user.name })} wide>
      <div className="grid gap-group md:grid-cols-2 xl:grid-cols-3">
        {(currencies.length ? currencies : ["EUR"]).map((currency) => {
          const say = (value: number) => money(value, currency);
          const of = (day: Day) => day.collected[currency] ?? 0;
          return (
            <Metric
              key={currency}
              label={t("hotels.collectedToday")}
              value={say(of(today))}
              {...versus(of(today), of(yesterday), t, say)}
            >
              <Bars label={t("hotels.collectedByDay", { currency })} items={series(of, say)} />
            </Metric>
          );
        })}
        <Metric
          label={t("hotels.newGuestsToday")}
          value={today.guests}
          {...versus(today.guests, yesterday.guests, t)}
        >
          <Bars label={t("hotels.newGuestsByDay")} items={series((day) => day.guests)} />
        </Metric>
        <Metric
          label={t("hotels.newBookingsToday")}
          value={today.bookings}
          {...versus(today.bookings, yesterday.bookings, t)}
        >
          <Bars label={t("hotels.newBookingsByDay")} items={series((day) => day.bookings)} />
        </Metric>
      </div>
      <div className="grid grid-cols-2 gap-group lg:grid-cols-4">
        <Metric
          label={t("hotels.hotels")}
          value={hotels.length}
          change={t("hotels.newIn30Days", { newHotels })}
          trend={newHotels ? "up" : "flat"}
        />
        <Metric label={t("hotels.guestsOnRecord")} value={sum("guests")} />
        <Metric label={t("hotels.bookingsOnRecord")} value={sum("bookings")} />
        <Metric
          label={t("hotels.occupancyTonight")}
          value={`${percent(sum("taken"), sum("rooms"))}%`}
          change={t("hotels.ofRooms", { sum: sum("taken"), sum1: sum("rooms") })}
        />
      </div>
      <Panel title={t("hotels.hotels")} action={<AddHotel onAdded={reload} />}>
        <Table
          caption={t("hotels.hotelsToday")}
          columns={columnsOf(t)}
          rows={hotels}
          rowKey={(hotel) => hotel.id}
          pageSize={20}
          empty={t("hotels.thereAreNoHotelsYet")}
        />
      </Panel>
    </Shell>
  );
};
