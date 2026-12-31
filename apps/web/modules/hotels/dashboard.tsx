"use client";

import { Badge, IconButton, Panel, Stats } from "@hostaria/design-system";
import Link from "next/link";
import { isTaken, roomOnDay } from "./building";
import { askCheckIn } from "./checkInForm";
import { type Booking, type Desk, day } from "./desk";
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
  const free = rooms.filter((room) => !isTaken(roomOnDay(room.id, today, desk).kind));
  const occupancy = rooms.length
    ? Math.round(((rooms.length - free.length) / rooms.length) * 100)
    : 0;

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
          <li key={stay.id} className="flex min-w-0 items-center gap-3 py-2.5">
            <span className="w-12 shrink-0 font-display text-lg font-semibold">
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
      <span className="text-[13px] text-muted">{note}</span>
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
      <Stats
        label="Today"
        items={[
          { label: "to arrive", value: arriving.length, tone: "action" },
          { label: "to leave", value: leaving.length, tone: "leave" },
          { label: "in house", value: inHouse.length },
          { label: "free rooms", value: free.length },
          { label: "occupancy", value: `${occupancy}%` },
        ]}
      />
      <div className="grid items-start gap-5 lg:grid-cols-2">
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
