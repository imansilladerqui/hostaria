"use client";

import {
  Button,
  type Column,
  ConfirmModal,
  IconButton,
  Panel,
  Table,
  TextField,
} from "@hostaria/design-system";
import { useState } from "react";
import { FieldsForm } from "@/modules/hotels/fieldsForm";
import { HotelScreen, type Screen } from "@/modules/hotels/hotelScreen";
import type { Category, Inventory } from "@/modules/hotels/inventory";

const Categories = ({ data: inventory, busy, run, ask }: Screen<Inventory>) => {
  const [removing, setRemoving] = useState<Category>();
  const count = (category: Category) =>
    inventory.rooms.filter((room) => room.categoryId === category.id).length;

  const edit = (category?: Category) =>
    ask({
      title: category ? `Edit ${category.name}` : "Add category",
      fields: (send) => (
        <FieldsForm
          submit={category ? "Save category" : "Add category"}
          busy={busy}
          onSubmit={({ name, rooms }) =>
            send({
              path: category ? `categories/${category.id}` : "categories",
              method: category ? "PATCH" : "POST",
              body: category ? { name } : { name, rooms: Number(rooms) },
              done: category ? "Category saved" : "Category added",
            })
          }
        >
          <TextField
            label="Name"
            name="name"
            autoComplete="off"
            defaultValue={category?.name}
            maxLength={60}
            required
          />
          {category ? null : (
            <TextField
              label="Rooms"
              name="rooms"
              type="number"
              inputMode="numeric"
              defaultValue={1}
              min={0}
              max={100}
              required
            />
          )}
        </FieldsForm>
      ),
    });

  const columns: Column<Category>[] = [
    { key: "name", header: "Name", value: (row) => row.name, sortable: true, filter: "text" },
    { key: "rooms", header: "Rooms", value: count, sortable: true },
  ];
  if (inventory.canManage) {
    columns.push({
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
    });
  }

  return (
    <Panel
      action={
        inventory.canManage ? (
          <Button variant="primary" onClick={() => edit()}>
            Add category
          </Button>
        ) : null
      }
    >
      <Table
        caption="Room categories"
        columns={columns}
        rows={inventory.categories}
        rowKey={(row) => row.id}
        pageSize={20}
        empty="No categories yet."
        emptyAction={
          inventory.canManage ? (
            <Button onClick={() => edit()}>Add your first category</Button>
          ) : null
        }
      />
      {removing ? (
        <ConfirmModal
          title={`Remove the category ${removing.name}?`}
          description="Only a category with no rooms can be removed."
          confirm="Remove category"
          onClose={() => setRemoving(undefined)}
          onConfirm={() => {
            setRemoving(undefined);
            run({ path: `categories/${removing.id}`, method: "DELETE", done: "Category removed" });
          }}
        />
      ) : null}
    </Panel>
  );
};

const CategoriesPage = () => (
  <HotelScreen<Inventory> source="inventory">{(screen) => <Categories {...screen} />}</HotelScreen>
);

export default CategoriesPage;
