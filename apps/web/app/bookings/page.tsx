"use client";

import {
  Badge,
  Button,
  type Column,
  ConfirmModal,
  IconButton,
  Panel,
  Segmented,
  Stats,
  Table,
} from "@hostaria/design-system";
import Link from "next/link";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { BookingForm } from "@/modules/hotels/bookingForm";
import { askCheckIn } from "@/modules/hotels/checkInForm";
import {
  type Booking,
  booked,
  type Desk,
  day,
  isLive,
  STATUS,
  STATUS_TONE,
} from "@/modules/hotels/desk";
import type { Screen } from "@/modules/hotels/hotelScreen";
import { money } from "@/modules/hotels/inventory";
import { MenuScreen } from "@/modules/hotels/menuScreen";

/** Which stays the table shows. */
const VIEWS = {
  all: "bookings.all",
  current: "bookings.currentAndComing",
  past: "bookings.pastAndCancelled",
} as const;

const Bookings = ({ data, busy, run, ask, hotelId }: Screen<Desk> & { hotelId: string }) => {
  const t = useT();
  const { guests, rooms, currency } = data;
  const [cancelling, setCancelling] = useState<Booking>();
  const guestNames = new Map(guests.map((guest) => [guest.id, guest.name]));
  const roomNumbers = new Map(rooms.map((room) => [room.id, room.number]));
  const ready = guests.length > 0 && rooms.length > 0;
  const [shown, setShown] = useState<keyof typeof VIEWS>("all");
  const { today } = data;
  const live = data.bookings.filter((each) => isLive(each.status));

  const edit = (booking?: Booking) =>
    ask({
      title: booking ? t("bookings.editBooking") : t("bookings.addBooking"),
      fields: (send) => (
        <BookingForm
          desk={data}
          booking={booking}
          busy={busy}
          onSubmit={(body) =>
            send({
              path: booking ? `bookings/${booking.id}` : "bookings",
              method: booking ? "PATCH" : "POST",
              body,
              done: booking ? t("bookings.bookingSaved") : (answer: unknown) => booked(answer, t),
            })
          }
        />
      ),
    });

  const checkIn = (booking: Booking) =>
    askCheckIn(
      t,
      ask,
      booking,
      guests.find((each) => each.id === booking.guestId),
      busy,
    );

  const columns: Column<Booking>[] = [
    {
      key: "guest",
      header: t("bookings.guest"),
      value: (row) => guestNames.get(row.guestId) ?? "",
      sortable: true,
      filter: "text",
    },
    {
      key: "room",
      header: t("bookings.room2"),
      value: (row) => roomNumbers.get(row.roomId) ?? "",
      sortable: true,
      filter: "select",
    },
    {
      key: "checkIn",
      header: t("bookings.checkIn"),
      value: (row) => row.checkIn,
      render: (row) => day(row.checkIn),
      sortable: true,
    },
    {
      key: "checkOut",
      header: t("bookings.checkOut3"),
      value: (row) => row.checkOut,
      render: (row) => day(row.checkOut),
      sortable: true,
    },
    {
      key: "price",
      header: t("bookings.perNight"),
      value: (row) => row.price ?? 0,
      render: (row) => money(row.price, currency),
      sortable: true,
    },
    {
      key: "status",
      header: t("bookings.status"),
      value: (row) => t(STATUS[row.status]),
      render: (row) => <Badge tone={STATUS_TONE[row.status]}>{t(STATUS[row.status])}</Badge>,
      filter: "select",
    },
    {
      key: "actions",
      header: t("bookings.actions"),
      value: () => "",
      // Every row shows the same actions; the ones its stage does not allow are disabled.
      render: (row) => {
        const who = guestNames.get(row.guestId);
        const confirmed = row.status === "confirmed";
        return (
          <span className="flex gap-near">
            <IconButton
              icon="checkIn"
              label={t("bookings.checkIn2", { who })}
              disabled={!confirmed || row.checkIn > data.today || row.checkOut <= data.today}
              onClick={() => checkIn(row)}
            />
            <IconButton
              as={Link}
              href={`/bookings/${encodeURIComponent(hotelId)}/${row.id}`}
              icon="account"
              label={t("bookings.accountOf", { who })}
            />
            <IconButton
              icon="open"
              label={t("bookings.editBookingOf", { who })}
              disabled={!confirmed}
              onClick={() => edit(row)}
            />
            <IconButton
              icon="cancel"
              tone="danger"
              label={t("bookings.cancelBookingOf", { who })}
              disabled={!confirmed || busy}
              onClick={() => setCancelling(row)}
            />
          </span>
        );
      },
    },
  ];

  const rows = data.bookings.filter(
    (each) => shown === "all" || isLive(each.status) === (shown === "current"),
  );

  return (
    <>
      <Stats
        label={t("bookings.today")}
        items={[
          {
            label: t("bookings.arriveToday"),
            value: live.filter((each) => each.checkIn === today).length,
            tone: "action",
          },
          {
            label: t("bookings.leaveToday"),
            value: live.filter((each) => each.checkOut === today).length,
            tone: "leave",
          },
          {
            label: t("bookings.inTheHouse"),
            value: live.filter((each) => each.status === "checked_in").length,
          },
        ]}
      />
      <Segmented
        label={t("bookings.bookingsShown")}
        value={shown}
        onChange={setShown}
        options={Object.entries(VIEWS).map(([value, label]) => ({
          value: value as keyof typeof VIEWS,
          label: t(label),
        }))}
      />
      <Panel
        action={
          ready ? (
            <Button variant="primary" onClick={() => edit()}>
              {t("bookings.addBooking")}
            </Button>
          ) : null
        }
      >
        <Table
          caption={t("bookings.bookings")}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          pageSize={20}
          empty={
            data.bookings.length > 0
              ? t("bookings.noBookingsInThisView")
              : ready
                ? t("bookings.noBookingsYet")
                : t("bookings.addARoomAndA")
          }
          emptyAction={
            ready && data.bookings.length === 0 ? (
              <Button onClick={() => edit()}>{t("bookings.addYourFirstBooking")}</Button>
            ) : null
          }
        />
        {cancelling ? (
          <ConfirmModal
            title={t("bookings.cancelTheBookingOf", { get: guestNames.get(cancelling.guestId) })}
            description={t("bookings.theRoomIsFreeAgain2")}
            confirm={t("bookings.cancelBooking")}
            onClose={() => setCancelling(undefined)}
            onConfirm={() => {
              setCancelling(undefined);
              run({
                path: `bookings/${cancelling.id}/cancel`,
                method: "POST",
                done: t("bookings.bookingCancelled"),
              });
            }}
          />
        ) : null}
      </Panel>
    </>
  );
};

const BookingsPage = () => {
  const t = useT();
  return (
    <MenuScreen<Desk> title={t("bookings.bookings")} source="desk">
      {(screen) => <Bookings {...screen} />}
    </MenuScreen>
  );
};

export default BookingsPage;
