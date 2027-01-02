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
import { floorOf, floors } from "@/modules/hotels/building";
import { FieldsForm } from "@/modules/hotels/fieldsForm";
import { HotelScreen, type Screen } from "@/modules/hotels/hotelScreen";
import { type Inventory, money, type Room, toPrice } from "@/modules/hotels/inventory";

const Rooms = ({ data: inventory, busy, run, ask }: Screen<Inventory>) => {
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
      <IconButton icon="open" label={`Edit room ${room.number}`} onClick={() => edit(room)} />
      <IconButton
        icon="remove"
        tone="danger"
        label={`Remove room ${room.number}`}
        disabled={busy}
        onClick={() => setRemoving(room)}
      />
    </>
  );

  const edit = (room?: Room) =>
    ask({
      title: room ? `Edit room ${room.number}` : "Add room",
      fields: (send) => (
        <FieldsForm
          submit={room ? "Save room" : "Add room"}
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
              done: room ? "Room saved" : "Room added",
            })
          }
        >
          <TextField
            label="Number"
            name="number"
            autoComplete="off"
            defaultValue={room?.number}
            maxLength={10}
            required
          />
          <TextField
            label="Floor, optional"
            name="floor"
            type="number"
            inputMode="numeric"
            defaultValue={room?.floor ?? ""}
            placeholder="From the number…"
            min={-5}
            max={200}
            step={1}
          />
          <SelectField label="Category" name="categoryId" defaultValue={room?.categoryId}>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </SelectField>
          <TextField
            label={`Own price per night (${currency}), optional`}
            name="price"
            type="number"
            inputMode="decimal"
            defaultValue={room?.price ?? ""}
            placeholder="Same as the category…"
            min={0.01}
            max={1000000}
            step={0.01}
          />
        </FieldsForm>
      ),
    });

  const columns: Column<Room>[] = [
    { key: "number", header: "Number", value: (row) => row.number, sortable: true, filter: "text" },
    {
      key: "floor",
      header: "Floor",
      value: (row) => floorOf({ ...row, category: "", price: null }) ?? "",
      sortable: true,
      filter: "select",
    },
    {
      key: "category",
      header: "Category",
      value: (row) => categoryOf(row)?.name ?? "",
      sortable: true,
      filter: "select",
    },
    {
      key: "price",
      header: "Price per night",
      value: (row) => priceOf(row) ?? 0,
      render: (row) => (
        <span className="inline-flex flex-wrap items-center gap-near">
          {money(priceOf(row), currency)}
          {row.price === null ? null : <Badge tone="action">Own price</Badge>}
        </span>
      ),
      sortable: true,
    },
  ];
  if (canManage) {
    columns.push({
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (row) => <span className="flex gap-near">{actions(row)}</span>,
    });
  }

  const empty = categories.length > 0 ? "No rooms yet." : "Add a category first.";

  return (
    <>
      <Stats
        label="The hotel"
        items={[
          { label: "rooms", value: inventory.rooms.length },
          { label: "floors", value: building.filter((each) => each.floor !== null).length },
          {
            label: "own price",
            value: inventory.rooms.filter((room) => room.price !== null).length,
            tone: "action",
          },
        ]}
      />
      <Segmented
        label="View"
        value={view}
        onChange={setView}
        options={[
          { value: "building", label: "Building" },
          { value: "list", label: "List" },
        ]}
      />
      <Panel
        action={
          canManage && categories.length > 0 ? (
            <Button variant="primary" onClick={() => edit()}>
              Add room
            </Button>
          ) : null
        }
      >
        {view === "list" ? (
          <Table
            caption="Rooms"
            columns={columns}
            rows={inventory.rooms}
            rowKey={(row) => row.id}
            pageSize={20}
            empty={empty}
            emptyAction={
              canManage && categories.length > 0 ? (
                <Button onClick={() => edit()}>Add your first room</Button>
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
                  note={room.price === null ? undefined : "Own price"}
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
          title={`Remove room ${removing.number}?`}
          description="It is deleted from this hotel."
          confirm="Remove room"
          onClose={() => setRemoving(undefined)}
          onConfirm={() => {
            setRemoving(undefined);
            run({ path: `rooms/${removing.id}`, method: "DELETE", done: "Room removed" });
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
