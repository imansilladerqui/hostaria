"use client";

import { Bars, type Column, Loading, Metric, Panel, Table } from "@hostaria/design-system";
import Link from "next/link";
import type { User } from "@/lib/api";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { AddHotel } from "./addHotel";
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
const SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** How today compares with yesterday, in words. */
const versus = (today: number, yesterday: number, say = (value: number) => String(value)) => {
  const by = Math.round((today - yesterday) * 100) / 100;
  if (by === 0) return { change: "Same as yesterday", trend: "flat" as const };
  return {
    change: `${say(Math.abs(by))} ${by > 0 ? "more" : "less"} than yesterday`,
    trend: by > 0 ? ("up" as const) : ("down" as const),
  };
};

const COLUMNS: Column<Hotel>[] = [
  {
    key: "name",
    header: "Hotel",
    value: (row) => row.name,
    render: (row) => (
      <Link href={`/hotels/${row.id}`} className="font-semibold text-action hover:underline">
        {row.name}
      </Link>
    ),
    sortable: true,
    filter: "text",
  },
  { key: "city", header: "City", value: (row) => row.city, sortable: true, filter: "select" },
  {
    key: "collected",
    header: "Collected today",
    value: (row) => row.collected,
    render: (row) => money(row.collected, row.currency),
    sortable: true,
  },
  { key: "newGuests", header: "New guests", value: (row) => row.newGuests, sortable: true },
  { key: "guests", header: "Guests", value: (row) => row.guests, sortable: true },
  { key: "rooms", header: "Rooms", value: (row) => row.rooms, sortable: true },
  {
    key: "occupancy",
    header: "Occupancy",
    value: (row) => percent(row.taken, row.rooms),
    render: (row) => `${percent(row.taken, row.rooms)}%`,
    sortable: true,
  },
  { key: "team", header: "Team", value: (row) => row.team, sortable: true },
];

/** The state and growth of the whole platform, for its administrators. */
export const PlatformDashboard = ({ user }: { user: User }) => {
  const { data, error, reload } = useData<Overview>("overview");
  if (!data) return <Loading error={error} />;
  const { hotels, days, newHotels } = data;
  const sum = (key: "rooms" | "taken" | "guests" | "bookings") =>
    hotels.reduce((total, hotel) => total + hotel[key], 0);
  const at = days.map((day, index) => ({
    ...day,
    label: SHORT.format(Date.now() - (days.length - 1 - index) * 86_400_000),
  }));
  const [yesterday, today] = [at.at(-2) as Day, at.at(-1) as Day];
  const series = (of: (day: Day) => number, say?: (value: number) => string) =>
    at.map((day) => ({ label: day.label, value: of(day), shown: say?.(of(day)) }));
  // Money of different currencies is never added together.
  const currencies = [...new Set(hotels.map((hotel) => hotel.currency))];

  return (
    <Shell user={user} title={`Hello, ${user.name}`} wide>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(currencies.length ? currencies : ["EUR"]).map((currency) => {
          const say = (value: number) => money(value, currency);
          const of = (day: Day) => day.collected[currency] ?? 0;
          return (
            <Metric
              key={currency}
              label="Collected today"
              value={say(of(today))}
              {...versus(of(today), of(yesterday), say)}
            >
              <Bars label={`Collected by day, ${currency}`} items={series(of, say)} />
            </Metric>
          );
        })}
        <Metric
          label="New guests today"
          value={today.guests}
          {...versus(today.guests, yesterday.guests)}
        >
          <Bars label="New guests by day" items={series((day) => day.guests)} />
        </Metric>
        <Metric
          label="New bookings today"
          value={today.bookings}
          {...versus(today.bookings, yesterday.bookings)}
        >
          <Bars label="New bookings by day" items={series((day) => day.bookings)} />
        </Metric>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Metric
          label="Hotels"
          value={hotels.length}
          change={`${newHotels} new in 30 days`}
          trend={newHotels ? "up" : "flat"}
        />
        <Metric label="Guests on record" value={sum("guests")} />
        <Metric label="Bookings on record" value={sum("bookings")} />
        <Metric
          label="Occupancy tonight"
          value={`${percent(sum("taken"), sum("rooms"))}%`}
          change={`${sum("taken")} of ${sum("rooms")} rooms`}
        />
      </div>
      <Panel title="Hotels" action={<AddHotel onAdded={reload} />}>
        <Table
          caption="Hotels today"
          columns={COLUMNS}
          rows={hotels}
          rowKey={(hotel) => hotel.id}
          pageSize={20}
          empty="There are no hotels yet."
        />
      </Panel>
    </Shell>
  );
};
