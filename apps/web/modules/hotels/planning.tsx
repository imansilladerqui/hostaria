"use client";

import {
  Badge,
  Button,
  DayStrip,
  Floor,
  IconButton,
  Panel,
  RoomTile,
  Segmented,
  Stats,
} from "@hostaria/design-system";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useT } from "@/lib/i18n";
import { locale } from "@/lib/locale";
import { BookingForm } from "./bookingForm";
import { addDays, fits, floorOf, floors, isTaken, roomOnDay, stripDays } from "./building";
import { askCheckIn } from "./checkInForm";
import { type Booking, booked, type Desk, day, isLive, isOff, STATUS, STATUS_TONE } from "./desk";
import type { Screen } from "./hotelScreen";

const FILTERS = { all: "planning.all", taken: "planning.taken", free: "planning.free" } as const;
const monthOf = (date: string) =>
  new Intl.DateTimeFormat(locale(), { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(date),
  );
const STRIP = 14;
const OVERDUE = "planning.checkOutOverdue";

/** The hotel as a building: a day picked above, every room below and the details beside it. */
export const Planning = ({
  data: desk,
  busy,
  run,
  ask,
  hotelId,
}: Screen<Desk> & { hotelId: string }) => {
  const t = useT();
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
      done: t("planning.roomChanged"),
    });
  };

  const book = (target: string) =>
    ask({
      title: t("planning.addBooking"),
      fields: (send) => (
        <BookingForm
          desk={desk}
          start={{ roomId: target, checkIn: picked }}
          busy={busy}
          onSubmit={(body) =>
            send({
              path: "bookings",
              method: "POST",
              body,
              done: (answer: unknown) => booked(answer, t),
            })
          }
        />
      ),
    });

  const detail = ({ kind, occupant, leaver }: (typeof here)[number]) => {
    if (kind === "swap") return t("planning.leaves", { nameOf: nameOf(leaver) });
    if (kind === "leave") {
      return leaver && leaver.checkOut < picked ? t(OVERDUE) : t("planning.freeTonight");
    }
    if (!occupant) return "";
    if (picked === today && occupant.status === "confirmed") return t("planning.notCheckedIn");
    return t("planning.leaves2", { day: day(occupant.checkOut) });
  };

  const shown = selected
    ? bookings.filter(
        (each) => each.roomId === selected.id && !isOff(each.status) && each.checkOut >= picked,
      )
    : [];

  return (
    <>
      <DayStrip
        title={monthOf(picked)}
        days={days}
        selected={picked}
        today={today}
        onSelect={pick}
        onPrevious={() => shift(-7)}
        onNext={() => shift(7)}
      />
      <div className="flex flex-wrap items-start gap-section">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-item">
          <Segmented
            label={t("planning.roomsShown")}
            value={filter}
            onChange={setFilter}
            options={Object.entries(FILTERS).map(([value, label]) => ({
              value: value as keyof typeof FILTERS,
              label: t(label),
            }))}
          />
          {moving ? (
            <div
              role="status"
              className="flex animate-rise flex-wrap items-center gap-item rounded-panel bg-ok px-group py-item text-ok-ink"
            >
              <span className="mr-auto">
                {t("planning.chooseAFreeRoomFor")} {nameOf(moving)}, {day(moving.checkIn)}{" "}
                {t("planning.to")} {day(moving.checkOut)}.
              </span>
              <Button onClick={() => setMovingId(undefined)}>{t("planning.keepTheRoom")}</Button>
            </div>
          ) : null}
          {rooms.length === 0 ? (
            <p className="text-muted">{t("planning.addRoomsToSeeThe")}</p>
          ) : null}
          {/* Keyed by day, so the building enters again and the change of date is seen. */}
          <div key={picked} className="flex flex-col gap-item">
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
                      urgent={detail(state) === t(OVERDUE)}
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
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-item lg:max-w-[360px]">
          {selected ? (
            <Panel
              title={t("planning.room", { number: selected.number })}
              description={t("planning.floor", {
                category: selected.category,
                value: floorOf(selected) ?? "—",
              })}
              action={<Button onClick={() => setRoomId(undefined)}>{t("planning.close")}</Button>}
            >
              {shown.length === 0 ? (
                <p className="text-muted">{t("planning.noStaysFromThisDay")}</p>
              ) : null}
              <ul className="flex flex-col gap-near">
                {shown.map((stay) => {
                  const who = nameOf(stay);
                  const live = isLive(stay.status);
                  return (
                    <li
                      key={stay.id}
                      className="flex flex-col gap-near rounded-field bg-ground p-item"
                    >
                      <span className="flex flex-wrap items-center justify-between gap-near">
                        <span className="font-semibold">{who}</span>
                        <Badge tone={STATUS_TONE[stay.status]}>{t(STATUS[stay.status])}</Badge>
                      </span>
                      <span className="text-small text-muted">
                        {day(stay.checkIn)} {t("planning.to")} {day(stay.checkOut)}
                      </span>
                      <span className="flex flex-wrap items-center gap-near">
                        <IconButton
                          icon="checkIn"
                          label={t("planning.checkIn", { who })}
                          disabled={
                            stay.status !== "confirmed" ||
                            stay.checkIn > today ||
                            stay.checkOut <= today
                          }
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
                        <IconButton
                          as={Link}
                          href={`/bookings/${encodeURIComponent(hotelId)}/${stay.id}`}
                          icon="account"
                          label={t("planning.accountOf", { who })}
                        />
                        <Button busy={busy} disabled={!live} onClick={() => setMovingId(stay.id)}>
                          {t("planning.changeRoom")}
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
                    {t("planning.newBookingHere")}
                  </Button>
                  {guests.length === 0 ? (
                    <p className="text-small text-muted">{t("planning.addAGuestFirst")}</p>
                  ) : null}
                </>
              ) : null}
            </Panel>
          ) : null}
          <Stats
            label={t("planning.theDay")}
            items={[
              {
                label: t("planning.arrive"),
                value: here.filter((each) => each.occupant?.checkIn === picked).length,
                tone: "action",
              },
              {
                label: t("planning.leave"),
                value: here.filter((each) => each.leaver).length,
                tone: "leave",
              },
              { label: t("planning.roomsFreeShort"), value: free },
            ]}
          />
        </div>
      </div>
    </>
  );
};
