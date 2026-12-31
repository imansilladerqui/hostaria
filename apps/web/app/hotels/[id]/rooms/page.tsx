"use client";

import {
  Badge,
  Button,
  type Column,
  ConfirmModal,
  IconButton,
  Panel,
  SelectField,
  Table,
  TextField,
} from "@hostaria/design-system";
import { useState } from "react";
import { FieldsForm } from "@/modules/hotels/fieldsForm";
import { money, type Room, toPrice } from "@/modules/hotels/inventory";
import { InventoryScreen, type Screen } from "@/modules/hotels/inventoryScreen";

const Rooms = ({ inventory, busy, run, ask }: Screen) => {
  const { categories, currency, canManage } = inventory;
  const [removing, setRemoving] = useState<Room>();
  const categoryOf = (room: Room) => categories.find((each) => each.id === room.categoryId);
  const priceOf = (room: Room) => room.price ?? categoryOf(room)?.price ?? null;

  const edit = (room?: Room) =>
    ask({
      title: room ? `Edit room ${room.number}` : "Add room",
      fields: (send) => (
        <FieldsForm
          submit={room ? "Save room" : "Add room"}
          busy={busy}
          onSubmit={({ number, categoryId, price }) =>
            send({
              path: room ? `rooms/${room.id}` : "rooms",
              method: room ? "PATCH" : "POST",
              body: { number, categoryId, price: toPrice(price) },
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
        <span className="inline-flex flex-wrap items-center gap-2">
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
      render: (row) => (
        <span className="flex gap-2">
          <IconButton icon="open" label={`Edit room ${row.number}`} onClick={() => edit(row)} />
          <IconButton
            icon="remove"
            tone="danger"
            label={`Remove room ${row.number}`}
            disabled={busy}
            onClick={() => setRemoving(row)}
          />
        </span>
      ),
    });
  }

  return (
    <Panel
      title="Rooms"
      action={
        canManage && categories.length > 0 ? (
          <Button variant="primary" onClick={() => edit()}>
            Add room
          </Button>
        ) : null
      }
    >
      <Table
        caption="Rooms"
        columns={columns}
        rows={inventory.rooms}
        rowKey={(row) => row.id}
        pageSize={20}
        empty={categories.length > 0 ? "No rooms yet." : "Add a category first."}
      />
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
    </Panel>
  );
};

const RoomsPage = () => <InventoryScreen>{(screen) => <Rooms {...screen} />}</InventoryScreen>;

export default RoomsPage;
