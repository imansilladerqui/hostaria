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
  all: "All",
  current: "Current and coming",
  past: "Past and cancelled",
} as const;

const Bookings = ({ data, busy, run, ask, hotelId }: Screen<Desk> & { hotelId: string }) => {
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
      title: booking ? "Edit booking" : "Add booking",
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
              done: booking ? "Booking saved" : booked,
            })
          }
        />
      ),
    });

  const checkIn = (booking: Booking) =>
    askCheckIn(
      ask,
      booking,
      guests.find((each) => each.id === booking.guestId),
      busy,
    );

  const columns: Column<Booking>[] = [
    {
      key: "guest",
      header: "Guest",
      value: (row) => guestNames.get(row.guestId) ?? "",
      sortable: true,
      filter: "text",
    },
    {
      key: "room",
      header: "Room",
      value: (row) => roomNumbers.get(row.roomId) ?? "",
      sortable: true,
      filter: "select",
    },
    {
      key: "checkIn",
      header: "Check-in",
      value: (row) => row.checkIn,
      render: (row) => day(row.checkIn),
      sortable: true,
    },
    {
      key: "checkOut",
      header: "Check-out",
      value: (row) => row.checkOut,
      render: (row) => day(row.checkOut),
      sortable: true,
    },
    {
      key: "price",
      header: "Per night",
      value: (row) => row.price ?? 0,
      render: (row) => money(row.price, currency),
      sortable: true,
    },
    {
      key: "status",
      header: "Status",
      value: (row) => STATUS[row.status],
      render: (row) => <Badge tone={STATUS_TONE[row.status]}>{STATUS[row.status]}</Badge>,
      filter: "select",
    },
    {
      key: "actions",
      header: "Actions",
      value: () => "",
      // Every row shows the same actions; the ones its stage does not allow are disabled.
      render: (row) => {
        const who = guestNames.get(row.guestId);
        const confirmed = row.status === "confirmed";
        return (
          <span className="flex gap-near">
            <IconButton
              icon="checkIn"
              label={`Check in ${who}`}
              disabled={!confirmed || row.checkIn > data.today || row.checkOut <= data.today}
              onClick={() => checkIn(row)}
            />
            <IconButton
              as={Link}
              href={`/bookings/${encodeURIComponent(hotelId)}/${row.id}`}
              icon="account"
              label={`Account of ${who}`}
            />
            <IconButton
              icon="open"
              label={`Edit booking of ${who}`}
              disabled={!confirmed}
              onClick={() => edit(row)}
            />
            <IconButton
              icon="cancel"
              tone="danger"
              label={`Cancel booking of ${who}`}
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
        label="Today"
        items={[
          {
            label: "arrive today",
            value: live.filter((each) => each.checkIn === today).length,
            tone: "action",
          },
          {
            label: "leave today",
            value: live.filter((each) => each.checkOut === today).length,
            tone: "leave",
          },
          {
            label: "in the house",
            value: live.filter((each) => each.status === "checked_in").length,
          },
        ]}
      />
      <Segmented
        label="Bookings shown"
        value={shown}
        onChange={setShown}
        options={Object.entries(VIEWS).map(([value, label]) => ({
          value: value as keyof typeof VIEWS,
          label,
        }))}
      />
      <Panel
        action={
          ready ? (
            <Button variant="primary" onClick={() => edit()}>
              Add booking
            </Button>
          ) : null
        }
      >
        <Table
          caption="Bookings"
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          pageSize={20}
          empty={
            data.bookings.length > 0
              ? "No bookings in this view."
              : ready
                ? "No bookings yet."
                : "Add a room and a guest first."
          }
          emptyAction={
            ready && data.bookings.length === 0 ? (
              <Button onClick={() => edit()}>Add your first booking</Button>
            ) : null
          }
        />
        {cancelling ? (
          <ConfirmModal
            title={`Cancel the booking of ${guestNames.get(cancelling.guestId)}?`}
            description="The room is free again. The booking stays on record."
            confirm="Cancel booking"
            onClose={() => setCancelling(undefined)}
            onConfirm={() => {
              setCancelling(undefined);
              run({
                path: `bookings/${cancelling.id}/cancel`,
                method: "POST",
                done: "Booking cancelled",
              });
            }}
          />
        ) : null}
      </Panel>
    </>
  );
};

const BookingsPage = () => (
  <MenuScreen<Desk> title="Bookings" source="desk">
    {(screen) => <Bookings {...screen} />}
  </MenuScreen>
);

export default BookingsPage;
