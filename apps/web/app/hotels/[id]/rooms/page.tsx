"use client";

import {
  Badge,
  Button,
  type Column,
  ConfirmModal,
  Floor,
  IconButton,
  Panel,
  RoomCard,
  Segmented,
  SelectField,
  Stats,
  Table,
  TextField,
} from "@hostaria/design-system";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { floorOf, floors } from "@/modules/hotels/building";
import { FieldsForm } from "@/modules/hotels/fieldsForm";
import { HotelScreen, type Screen } from "@/modules/hotels/hotelScreen";
import { type Inventory, money, type Room, toPrice } from "@/modules/hotels/inventory";

const Rooms = ({ data: inventory, busy, run, ask }: Screen<Inventory>) => {
  const t = useT();
  const { categories, currency, canManage } = inventory;
  const [removing, setRemoving] = useState<Room>();
  const categoryOf = (room: Room) => categories.find((each) => each.id === room.categoryId);
  const priceOf = (room: Room) => room.price ?? categoryOf(room)?.price ?? null;
  const [view, setView] = useState<"building" | "list">("building");
  const building = floors(
    inventory.rooms.map((room) => ({ ...room, category: categoryOf(room)?.name ?? "" })),
  );
  const actions = (room: Room) => (
    <>
      <IconButton
        icon="open"
        label={t("hotels.editRoom", { number: room.number })}
        onClick={() => edit(room)}
      />
      <IconButton
        icon="remove"
        tone="danger"
        label={t("hotels.removeRoom", { number: room.number })}
        disabled={busy}
        onClick={() => setRemoving(room)}
      />
    </>
  );

  const edit = (room?: Room) =>
    ask({
      title: room ? t("hotels.editRoom", { number: room.number }) : t("hotels.addRoom"),
      fields: (send) => (
        <FieldsForm
          submit={room ? t("hotels.saveRoom") : t("hotels.addRoom")}
          busy={busy}
          onSubmit={({ number, categoryId, price, floor }) =>
            send({
              path: room ? `rooms/${room.id}` : "rooms",
              method: room ? "PATCH" : "POST",
              body: {
                number,
                categoryId,
                price: toPrice(price),
                floor: floor === "" ? null : Number(floor),
              },
              done: room ? t("hotels.roomSaved") : t("hotels.roomAdded"),
            })
          }
        >
          <TextField
            label={t("hotels.number")}
            name="number"
            autoComplete="off"
            defaultValue={room?.number}
            maxLength={10}
            required
          />
          <TextField
            label={t("hotels.floorOptional")}
            name="floor"
            type="number"
            inputMode="numeric"
            defaultValue={room?.floor ?? ""}
            placeholder={t("hotels.fromTheNumber")}
            min={-5}
            max={200}
            step={1}
          />
          <SelectField
            label={t("hotels.category")}
            name="categoryId"
            defaultValue={room?.categoryId}
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </SelectField>
          <TextField
            label={t("hotels.ownPricePerNightOptional", { currency })}
            name="price"
            type="number"
            inputMode="decimal"
            defaultValue={room?.price ?? ""}
            placeholder={t("hotels.sameAsTheCategory")}
            min={0.01}
            max={1000000}
            step={0.01}
          />
        </FieldsForm>
      ),
    });

  const columns: Column<Room>[] = [
    {
      key: "number",
      header: t("hotels.number"),
      value: (row) => row.number,
      sortable: true,
      filter: "text",
    },
    {
      key: "floor",
      header: t("hotels.floor"),
      value: (row) => floorOf({ ...row, category: "", price: null }) ?? "",
      sortable: true,
      filter: "select",
    },
    {
      key: "category",
      header: t("hotels.category"),
      value: (row) => categoryOf(row)?.name ?? "",
      sortable: true,
      filter: "select",
    },
    {
      key: "price",
      header: t("hotels.pricePerNight"),
      value: (row) => priceOf(row) ?? 0,
      render: (row) => (
        <span className="inline-flex flex-wrap items-center gap-near">
          {money(priceOf(row), currency)}
          {row.price === null ? null : <Badge tone="action">{t("hotels.ownPrice")}</Badge>}
        </span>
      ),
      sortable: true,
    },
  ];
  if (canManage) {
    columns.push({
      key: "actions",
      header: t("hotels.actions"),
      value: () => "",
      render: (row) => <span className="flex gap-near">{actions(row)}</span>,
    });
  }

  const empty = categories.length > 0 ? t("hotels.noRoomsYet") : t("hotels.addACategoryFirst");

  return (
    <>
      <Stats
        label={t("hotels.theHotel")}
        items={[
          { label: t("hotels.roomsCount"), value: inventory.rooms.length },
          {
            label: t("hotels.floorsCount"),
            value: building.filter((each) => each.floor !== null).length,
          },
          {
            label: t("hotels.ownPrice2"),
            value: inventory.rooms.filter((room) => room.price !== null).length,
            tone: "action",
          },
        ]}
      />
      <Segmented
        label={t("hotels.view")}
        value={view}
        onChange={setView}
        options={[
          { value: "building", label: t("hotels.building") },
          { value: "list", label: t("hotels.list") },
        ]}
      />
      <Panel
        action={
          canManage && categories.length > 0 ? (
            <Button variant="primary" onClick={() => edit()}>
              {t("hotels.addRoom")}
            </Button>
          ) : null
        }
      >
        {view === "list" ? (
          <Table
            caption={t("hotels.rooms")}
            columns={columns}
            rows={inventory.rooms}
            rowKey={(row) => row.id}
            pageSize={20}
            empty={empty}
            emptyAction={
              canManage && categories.length > 0 ? (
                <Button onClick={() => edit()}>{t("hotels.addYourFirstRoom")}</Button>
              ) : null
            }
          />
        ) : building.length === 0 ? (
          <p className="text-muted">{empty}</p>
        ) : (
          building.map(({ floor, rooms }, level) => (
            <Floor
              key={floor ?? "none"}
              label={floor === null ? "—" : String(floor)}
              total={rooms.length}
            >
              {rooms.map((room, index) => (
                <RoomCard
                  key={room.id}
                  number={room.number}
                  category={room.category}
                  price={money(priceOf(room), currency)}
                  note={room.price === null ? undefined : t("hotels.ownPrice")}
                  actions={canManage ? actions(room) : undefined}
                  delay={Math.min(level * 60 + index * 18, 320)}
                />
              ))}
            </Floor>
          ))
        )}
      </Panel>
      {removing ? (
        <ConfirmModal
          title={t("hotels.removeRoom2", { number: removing.number })}
          description={t("hotels.itIsDeletedFromThis")}
          confirm={t("hotels.removeRoom3")}
          onClose={() => setRemoving(undefined)}
          onConfirm={() => {
            setRemoving(undefined);
            run({ path: `rooms/${removing.id}`, method: "DELETE", done: t("hotels.roomRemoved") });
          }}
        />
      ) : null}
    </>
  );
};

const RoomsPage = () => (
  <HotelScreen<Inventory> source="inventory">{(screen) => <Rooms {...screen} />}</HotelScreen>
);

export default RoomsPage;
