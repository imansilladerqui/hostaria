"use client";

import {
  Button,
  type Column,
  ConfirmModal,
  IconButton,
  Panel,
  Stats,
  Table,
} from "@hostaria/design-system";
import { useState } from "react";
import { useGuestSearch } from "@/lib/guestSearch";
import type { Desk, Guest } from "@/modules/hotels/desk";
import { FieldsForm } from "@/modules/hotels/fieldsForm";
import { GuestFields, toGuest } from "@/modules/hotels/guestFields";
import type { Screen } from "@/modules/hotels/hotelScreen";
import { MenuScreen } from "@/modules/hotels/menuScreen";

const Guests = ({ data, busy, run, ask }: Screen<Desk>) => {
  const [removing, setRemoving] = useState<Guest>();
  const sought = useGuestSearch();

  const edit = (guest?: Guest) =>
    ask({
      title: guest ? `Edit ${guest.name}` : "Add guest",
      fields: (send) => (
        <FieldsForm
          submit={guest ? "Save guest" : "Add guest"}
          busy={busy}
          onSubmit={(fields) =>
            send({
              path: guest ? `guests/${guest.id}` : "guests",
              method: guest ? "PATCH" : "POST",
              body: toGuest(fields),
              done: guest ? "Guest saved" : "Guest added",
            })
          }
        >
          <GuestFields guest={guest} />
        </FieldsForm>
      ),
    });

  const columns: Column<Guest>[] = [
    { key: "name", header: "Name", value: (row) => row.name, sortable: true, filter: "text" },
    { key: "email", header: "Email", value: (row) => row.email ?? "", filter: "text" },
    { key: "phone", header: "Phone", value: (row) => row.phone ?? "" },
    { key: "country", header: "Country", value: (row) => row.country ?? "", sortable: true },
    {
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (row) => (
        <span className="flex gap-near">
          <IconButton icon="open" label={`Edit ${row.name}`} onClick={() => edit(row)} />
          <IconButton
            icon="remove"
            tone="danger"
            label={`Remove ${row.name}`}
            disabled={busy}
            onClick={() => setRemoving(row)}
          />
        </span>
      ),
    },
  ];

  const staying = data.bookings.filter((each) => each.status === "checked_in");
  const arriving = data.bookings.filter(
    (each) => each.status === "confirmed" && each.checkIn === data.today,
  );
  const people = (stays: typeof staying) => new Set(stays.map((each) => each.guestId)).size;

  return (
    <>
      <Stats
        label="Guests today"
        items={[
          { label: "guests", value: data.guests.length },
          { label: "in the house", value: people(staying) },
          { label: "arrive today", value: people(arriving), tone: "action" },
        ]}
      />
      <Panel
        action={
          <Button variant="primary" onClick={() => edit()}>
            Add guest
          </Button>
        }
      >
        <Table
          caption="Guests"
          columns={columns}
          rows={data.guests}
          rowKey={(row) => row.id}
          pageSize={20}
          key={sought}
          initialFilters={sought ? { name: sought } : undefined}
          empty="No guests yet."
          emptyAction={<Button onClick={() => edit()}>Add your first guest</Button>}
        />
        {removing ? (
          <ConfirmModal
            title={`Remove ${removing.name}?`}
            description="Their details are deleted. A guest with bookings cannot be removed."
            confirm="Remove guest"
            onClose={() => setRemoving(undefined)}
            onConfirm={() => {
              setRemoving(undefined);
              run({ path: `guests/${removing.id}`, method: "DELETE", done: "Guest removed" });
            }}
          />
        ) : null}
      </Panel>
    </>
  );
};

const GuestsPage = () => (
  <MenuScreen<Desk> title="Guests" source="desk">
    {(screen) => <Guests {...screen} />}
  </MenuScreen>
);

export default GuestsPage;
