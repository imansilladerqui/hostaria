"use client";

import {
  Badge,
  Button,
  DayStrip,
  Floor,
  IconButton,
  Panel,
  RoomTile,
  Stats,
} from "@hostaria/design-system";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BookingForm } from "./bookingForm";
import { addDays, fits, floorOf, floors, isTaken, roomOnDay, stripDays } from "./building";
import { askCheckIn } from "./checkInForm";
import { type Booking, booked, type Desk, day, isLive, isOff, STATUS } from "./desk";
import type { Screen } from "./hotelScreen";

const FILTERS = { all: "All", taken: "Taken", free: "Free" } as const;
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const STRIP = 14;

/** The hotel as a building: a day picked above, every room below and the details beside it. */
export const Planning = ({
  data: desk,
  busy,
  run,
  ask,
  hotelId,
}: Screen<Desk> & { hotelId: string }) => {
  const { today, rooms, bookings, guests } = desk;
  const [start, setStart] = useState(today);
  const [picked, setPicked] = useState(today);
  const [filter, setFilter] = useState<keyof typeof FILTERS>("all");
  const [roomId, setRoomId] = useState<string>();
  const [movingId, setMovingId] = useState<string>();
  const days = useMemo(() => stripDays(start, desk, STRIP), [start, desk]);
  const names = useMemo(() => new Map(guests.map((each) => [each.id, each.name])), [guests]);
  const nameOf = (booking?: Booking) => (booking ? names.get(booking.guestId) : undefined);
  const moving = bookings.find((each) => each.id === movingId);
  const selected = rooms.find((each) => each.id === roomId);
  const here = rooms.map((room) => ({ room, ...roomOnDay(room.id, picked, desk) }));
  const byRoom = new Map(here.map((each) => [each.room.id, each]));
  const free = here.filter((each) => !isTaken(each.kind)).length;

  const shift = (by: number) => {
    setStart(addDays(start, by));
    setPicked(addDays(picked, by));
  };
  const pick = (date: string) => {
    setPicked(date);
    // "Today" may be outside the days on screen.
    if (date < start || date >= addDays(start, STRIP)) setStart(date);
  };

  const press = (target: string) => {
    if (!moving) return setRoomId(target);
    setMovingId(undefined);
    setRoomId(target);
    run({
      path: `bookings/${moving.id}/move`,
      method: "POST",
      body: { roomId: target },
      done: "Room changed",
    });
  };

  const book = (target: string) =>
    ask({
      title: "Add booking",
      fields: (send) => (
        <BookingForm
          desk={desk}
          start={{ roomId: target, checkIn: picked }}
          busy={busy}
          onSubmit={(body) => send({ path: "bookings", method: "POST", body, done: booked })}
        />
      ),
    });

  const detail = ({ kind, occupant, leaver }: (typeof here)[number]) => {
    if (kind === "swap") return `${nameOf(leaver)} leaves`;
    if (kind === "leave") {
      return leaver && leaver.checkOut < picked ? "Check-out overdue" : "Free tonight";
    }
    if (!occupant) return "";
    if (picked === today && occupant.status === "confirmed") return "Not checked in";
    return `Leaves ${day(occupant.checkOut)}`;
  };

  const shown = selected
    ? bookings.filter(
        (each) => each.roomId === selected.id && !isOff(each.status) && each.checkOut >= picked,
      )
    : [];

  return (
    <>
      <DayStrip
        title={MONTH.format(new Date(picked))}
        days={days}
        selected={picked}
        today={today}
        onSelect={pick}
        onPrevious={() => shift(-7)}
        onNext={() => shift(7)}
      />
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-3">
          <fieldset className="flex w-fit gap-1 rounded-control border border-line bg-surface p-1">
            <legend className="sr-only">Rooms shown</legend>
            {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={`h-9 cursor-pointer rounded-lg px-3.5 text-[13px] font-semibold ${filter === key ? "bg-ink text-white" : "text-subtle hover:bg-ground"}`}
              >
                {FILTERS[key]}
              </button>
            ))}
          </fieldset>
          {moving ? (
            <div
              role="status"
              className="flex animate-rise flex-wrap items-center gap-3 rounded-panel bg-ok px-4 py-3 text-ok-ink"
            >
              <span className="mr-auto">
                Choose a free room for {nameOf(moving)}, {day(moving.checkIn)} to{" "}
                {day(moving.checkOut)}.
              </span>
              <Button onClick={() => setMovingId(undefined)}>Keep the room</Button>
            </div>
          ) : null}
          {rooms.length === 0 ? <p className="text-muted">Add rooms to see the building.</p> : null}
          {/* Keyed by day, so the building enters again and the change of date is seen. */}
          <div key={picked} className="flex flex-col gap-3">
            {floors(rooms).map(({ floor, rooms: own }, level) => (
              <Floor
                key={floor ?? "none"}
                label={floor === null ? "—" : String(floor)}
                taken={own.filter((room) => isTaken(byRoom.get(room.id)?.kind ?? "free")).length}
                total={own.length}
              >
                {own.map((room, index) => {
                  const state = byRoom.get(room.id) as (typeof here)[number];
                  const target = moving ? fits(room.id, moving, desk) : false;
                  return (
                    <RoomTile
                      key={room.id}
                      number={room.number}
                      category={room.category}
                      kind={state.kind}
                      guest={nameOf(state.occupant ?? state.leaver)}
                      detail={detail(state)}
                      strip={days.map((each) => isTaken(roomOnDay(room.id, each.date, desk).kind))}
                      selected={!moving && room.id === roomId}
                      target={target}
                      disabled={Boolean(moving) && !target}
                      dimmed={filter !== "all" && isTaken(state.kind) !== (filter === "taken")}
                      delay={Math.min(level * 60 + index * 18, 320)}
                      onClick={() => press(room.id)}
                    />
                  );
                })}
              </Floor>
            ))}
          </div>
        </div>
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-3 lg:max-w-[360px]">
          {selected ? (
            <Panel
              title={`Room ${selected.number}`}
              description={`${selected.category}, floor ${floorOf(selected) ?? "—"}`}
              action={<Button onClick={() => setRoomId(undefined)}>Close</Button>}
            >
              {shown.length === 0 ? <p className="text-muted">No stays from this day.</p> : null}
              <ul className="flex flex-col gap-2">
                {shown.map((stay) => {
                  const who = nameOf(stay);
                  const live = isLive(stay.status);
                  return (
                    <li key={stay.id} className="flex flex-col gap-2 rounded-control bg-ground p-3">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">{who}</span>
                        <Badge tone="action">{STATUS[stay.status]}</Badge>
                      </span>
                      <span className="text-[13px] text-muted">
                        {day(stay.checkIn)} to {day(stay.checkOut)}
                      </span>
                      <span className="flex flex-wrap items-center gap-2">
                        <IconButton
                          icon="checkIn"
                          label={`Check in ${who}`}
                          disabled={
                            stay.status !== "confirmed" ||
                            stay.checkIn > today ||
                            stay.checkOut <= today
                          }
                          onClick={() =>
                            askCheckIn(
                              ask,
                              stay,
                              guests.find((each) => each.id === stay.guestId),
                              busy,
                            )
                          }
                        />
                        <IconButton
                          as={Link}
                          href={`/bookings/${encodeURIComponent(hotelId)}/${stay.id}`}
                          icon="account"
                          label={`Account of ${who}`}
                        />
                        <Button disabled={!live || busy} onClick={() => setMovingId(stay.id)}>
                          Change room
                        </Button>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {!isTaken(byRoom.get(selected.id)?.kind ?? "free") && picked >= today ? (
                <>
                  <Button
                    variant="primary"
                    disabled={guests.length === 0}
                    onClick={() => book(selected.id)}
                  >
                    New booking here
                  </Button>
                  {guests.length === 0 ? (
                    <p className="text-[13px] text-muted">Add a guest first.</p>
                  ) : null}
                </>
              ) : null}
            </Panel>
          ) : null}
          <Stats
            label="The day"
            items={[
              {
                label: "arrive",
                value: here.filter((each) => each.occupant?.checkIn === picked).length,
                tone: "action",
              },
              { label: "leave", value: here.filter((each) => each.leaver).length, tone: "leave" },
              { label: "free", value: free },
            ]}
          />
        </div>
      </div>
    </>
  );
};
