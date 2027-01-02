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
import { useT } from "@/lib/i18n";
import type { Desk, Guest } from "@/modules/hotels/desk";
import { FieldsForm } from "@/modules/hotels/fieldsForm";
import { GuestFields, toGuest } from "@/modules/hotels/guestFields";
import type { Screen } from "@/modules/hotels/hotelScreen";
import { MenuScreen } from "@/modules/hotels/menuScreen";

const Guests = ({ data, busy, run, ask }: Screen<Desk>) => {
  const t = useT();
  const [removing, setRemoving] = useState<Guest>();
  const sought = useGuestSearch();

  const edit = (guest?: Guest) =>
    ask({
      title: guest ? t("guests.edit", { name: guest.name }) : t("guests.addGuest"),
      fields: (send) => (
        <FieldsForm
          submit={guest ? t("guests.saveGuest") : t("guests.addGuest")}
          busy={busy}
          onSubmit={(fields) =>
            send({
              path: guest ? `guests/${guest.id}` : "guests",
              method: guest ? "PATCH" : "POST",
              body: toGuest(fields),
              done: guest ? t("guests.guestSaved") : t("guests.guestAdded"),
            })
          }
        >
          <GuestFields guest={guest} />
        </FieldsForm>
      ),
    });

  const columns: Column<Guest>[] = [
    {
      key: "name",
      header: t("guests.name"),
      value: (row) => row.name,
      sortable: true,
      filter: "text",
    },
    { key: "email", header: t("guests.email"), value: (row) => row.email ?? "", filter: "text" },
    { key: "phone", header: t("guests.phone"), value: (row) => row.phone ?? "" },
    {
      key: "country",
      header: t("guests.country"),
      value: (row) => row.country ?? "",
      sortable: true,
    },
    {
      key: "actions",
      header: t("guests.actions"),
      value: () => "",
      render: (row) => (
        <span className="flex gap-near">
          <IconButton
            icon="open"
            label={t("guests.edit", { name: row.name })}
            onClick={() => edit(row)}
          />
          <IconButton
            icon="remove"
            tone="danger"
            label={t("guests.remove", { name: row.name })}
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
        label={t("guests.guestsToday")}
        items={[
          { label: t("guests.guestsCount"), value: data.guests.length },
          { label: t("guests.inTheHouse"), value: people(staying) },
          { label: t("guests.arriveToday"), value: people(arriving), tone: "action" },
        ]}
      />
      <Panel
        action={
          <Button variant="primary" onClick={() => edit()}>
            {t("guests.addGuest")}
          </Button>
        }
      >
        <Table
          caption={t("guests.guests")}
          columns={columns}
          rows={data.guests}
          rowKey={(row) => row.id}
          pageSize={20}
          key={sought}
          initialFilters={sought ? { name: sought } : undefined}
          empty={t("guests.noGuestsYet")}
          emptyAction={<Button onClick={() => edit()}>{t("guests.addYourFirstGuest")}</Button>}
        />
        {removing ? (
          <ConfirmModal
            title={t("guests.remove2", { name: removing.name })}
            description={t("guests.theirDetailsAreDeletedA")}
            confirm={t("guests.removeGuest")}
            onClose={() => setRemoving(undefined)}
            onConfirm={() => {
              setRemoving(undefined);
              run({
                path: `guests/${removing.id}`,
                method: "DELETE",
                done: t("guests.guestRemoved"),
              });
            }}
          />
        ) : null}
      </Panel>
    </>
  );
};

const GuestsPage = () => {
  const t = useT();
  return (
    <MenuScreen<Desk> title={t("guests.guests")} source="desk">
      {(screen) => <Guests {...screen} />}
    </MenuScreen>
  );
};

export default GuestsPage;
