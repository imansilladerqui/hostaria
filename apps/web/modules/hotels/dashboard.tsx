"use client";

import { Badge, Bars, IconButton, Metric, Panel } from "@hostaria/design-system";
import Link from "next/link";
import { addDays, stripDays } from "./building";
import { askCheckIn } from "./checkInForm";
import { type Booking, type Desk, day, isOff } from "./desk";
import { SHORT, versus } from "./figures";
import type { Screen } from "./hotelScreen";

/** What is happening at the hotel today, and what the desk still has to do. */
export const Dashboard = ({
  data: desk,
  busy,
  ask,
  hotelId,
}: Screen<Desk> & { hotelId: string }) => {
  const { today, rooms, bookings, guests } = desk;
  const names = new Map(guests.map((each) => [each.id, each.name]));
  const numbers = new Map(rooms.map((each) => [each.id, each.number]));
  // Those whose days passed stay here until someone marks them as not arrived.
  const arriving = bookings.filter((each) => each.status === "confirmed" && each.checkIn <= today);
  const inHouse = bookings.filter((each) => each.status === "checked_in");
  const leaving = inHouse.filter((each) => each.checkOut <= today);
  // The last two weeks, today last.
  const days = stripDays(addDays(today, -13), desk).map((each) => ({
    label: SHORT.format(new Date(each.date)),
    free: each.free,
    occupancy: Math.round(each.occupancy * 100),
    arrivals: bookings.filter((stay) => !isOff(stay.status) && stay.checkIn === each.date).length,
    departures: bookings.filter((stay) => !isOff(stay.status) && stay.checkOut === each.date)
      .length,
  }));
  const [before, now] = [days.at(-2), days.at(-1)] as [
    (typeof days)[number],
    (typeof days)[number],
  ];
  const series = (key: "occupancy" | "arrivals" | "departures", unit = "") =>
    days.map((each) => ({ label: each.label, value: each[key], shown: `${each[key]}${unit}` }));

  const list = (
    stays: Booking[],
    empty: string,
    row: (stay: Booking, who: string) => React.ReactNode,
  ) =>
    stays.length === 0 ? (
      <p className="text-muted">{empty}</p>
    ) : (
      <ul className="flex flex-col divide-y divide-line">
        {stays.map((stay) => (
          <li key={stay.id} className="flex min-w-0 items-center gap-item py-item">
            <span className="w-12 shrink-0 font-display text-title font-semibold">
              {numbers.get(stay.roomId)}
            </span>
            {row(stay, names.get(stay.guestId) ?? "")}
          </li>
        ))}
      </ul>
    );
  const person = (who: string, note: string) => (
    <span className="mr-auto flex min-w-0 flex-col">
      <span className="truncate font-semibold">{who}</span>
      <span className="text-small text-muted">{note}</span>
    </span>
  );
  const account = (stay: Booking, who: string) => (
    <IconButton
      as={Link}
      href={`/bookings/${encodeURIComponent(hotelId)}/${stay.id}`}
      icon="account"
      label={`Account of ${who}`}
    />
  );

  return (
    <>
      <div className="grid gap-group md:grid-cols-2 xl:grid-cols-3">
        <Metric
          label="Occupancy tonight"
          value={`${now.occupancy}%`}
          {...versus(now.occupancy, before.occupancy, (by) => `${by} points`)}
        >
          <Bars label="Occupancy by day" items={series("occupancy", "%")} />
        </Metric>
        <Metric
          label="Arrivals today"
          value={now.arrivals}
          {...versus(now.arrivals, before.arrivals)}
        >
          <Bars label="Arrivals by day" items={series("arrivals")} />
        </Metric>
        <Metric
          label="Departures today"
          value={now.departures}
          {...versus(now.departures, before.departures)}
        >
          <Bars label="Departures by day" items={series("departures")} />
        </Metric>
      </div>
      <div className="grid grid-cols-2 gap-group lg:grid-cols-4">
        <Metric label="Waiting to check in" value={arriving.length} />
        <Metric label="Waiting to check out" value={leaving.length} />
        <Metric label="In house" value={inHouse.length} />
        <Metric label="Free rooms" value={now.free} />
      </div>
      <div className="grid items-start gap-section lg:grid-cols-2">
        <Panel title="Arriving" action={<Link href="/bookings">All bookings</Link>}>
          {list(arriving, "Nobody left to check in today.", (stay, who) => (
            <>
              {person(who, `Until ${day(stay.checkOut)}`)}
              {stay.checkIn < today ? <Badge tone="neutral">Late</Badge> : null}
              <IconButton
                icon="checkIn"
                label={`Check in ${who}`}
                disabled={busy || stay.checkOut <= today}
                onClick={() =>
                  askCheckIn(
                    ask,
                    stay,
                    guests.find((each) => each.id === stay.guestId),
                    busy,
                  )
                }
              />
              {account(stay, who)}
            </>
          ))}
        </Panel>
        <Panel title="Leaving" action={<Link href="/planning">Open planning</Link>}>
          {list(leaving, "No check-outs pending today.", (stay, who) => (
            <>
              {person(who, `Check-out ${day(stay.checkOut)}`)}
              {stay.checkOut < today ? <Badge tone="neutral">Overdue</Badge> : null}
              {account(stay, who)}
            </>
          ))}
        </Panel>
      </div>
    </>
  );
};
