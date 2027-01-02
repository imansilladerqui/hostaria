"use client";

import { Badge, Bars, IconButton, Metric, Panel } from "@hostaria/design-system";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { addDays, stripDays } from "./building";
import { askCheckIn } from "./checkInForm";
import { type Booking, type Desk, day, isOff } from "./desk";
import { shortDay, versus } from "./figures";
import type { Screen } from "./hotelScreen";

/** What is happening at the hotel today, and what the desk still has to do. */
export const Dashboard = ({
  data: desk,
  busy,
  ask,
  hotelId,
}: Screen<Desk> & { hotelId: string }) => {
  const t = useT();
  const { today, rooms, bookings, guests } = desk;
  const names = new Map(guests.map((each) => [each.id, each.name]));
  const numbers = new Map(rooms.map((each) => [each.id, each.number]));
  // Those whose days passed stay here until someone marks them as not arrived.
  const arriving = bookings.filter((each) => each.status === "confirmed" && each.checkIn <= today);
  const inHouse = bookings.filter((each) => each.status === "checked_in");
  const leaving = inHouse.filter((each) => each.checkOut <= today);
  // The last two weeks, today last.
  const days = stripDays(addDays(today, -13), desk).map((each) => ({
    label: shortDay(new Date(each.date)),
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
      label={t("hotels.accountOf", { who })}
    />
  );

  return (
    <>
      <div className="grid gap-group md:grid-cols-2 xl:grid-cols-3">
        <Metric
          label={t("hotels.occupancyTonight")}
          value={`${now.occupancy}%`}
          {...versus(now.occupancy, before.occupancy, t, (by) => t("hotels.points", { by }))}
        >
          <Bars label={t("hotels.occupancyByDay")} items={series("occupancy", "%")} />
        </Metric>
        <Metric
          label={t("hotels.arrivalsToday")}
          value={now.arrivals}
          {...versus(now.arrivals, before.arrivals, t)}
        >
          <Bars label={t("hotels.arrivalsByDay")} items={series("arrivals")} />
        </Metric>
        <Metric
          label={t("hotels.departuresToday")}
          value={now.departures}
          {...versus(now.departures, before.departures, t)}
        >
          <Bars label={t("hotels.departuresByDay")} items={series("departures")} />
        </Metric>
      </div>
      <div className="grid grid-cols-2 gap-group lg:grid-cols-4">
        <Metric label={t("hotels.waitingToCheckIn")} value={arriving.length} />
        <Metric label={t("hotels.waitingToCheckOut")} value={leaving.length} />
        <Metric label={t("hotels.inHouse")} value={inHouse.length} />
        <Metric label={t("hotels.freeRooms")} value={now.free} />
      </div>
      <div className="grid items-start gap-section lg:grid-cols-2">
        <Panel
          title={t("hotels.arriving")}
          action={<Link href="/bookings">{t("hotels.allBookings")}</Link>}
        >
          {list(arriving, t("hotels.nobodyLeftToCheckIn"), (stay, who) => (
            <>
              {person(who, t("hotels.until", { day: day(stay.checkOut) }))}
              {stay.checkIn < today ? <Badge tone="neutral">{t("hotels.late")}</Badge> : null}
              <IconButton
                icon="checkIn"
                label={t("hotels.checkIn", { who })}
                disabled={busy || stay.checkOut <= today}
                onClick={() =>
                  askCheckIn(
                    t,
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
        <Panel
          title={t("hotels.leaving")}
          action={<Link href="/planning">{t("hotels.openPlanning")}</Link>}
        >
          {list(leaving, t("hotels.noCheckOutsPendingToday"), (stay, who) => (
            <>
              {person(who, t("hotels.checkOut", { day: day(stay.checkOut) }))}
              {stay.checkOut < today ? <Badge tone="neutral">{t("hotels.overdue")}</Badge> : null}
              {account(stay, who)}
            </>
          ))}
        </Panel>
      </div>
    </>
  );
};
