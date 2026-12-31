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
import type { Category } from "@/modules/hotels/inventory";
import { InventoryScreen, type Screen } from "@/modules/hotels/inventoryScreen";

const Categories = ({ inventory, busy, run, ask }: Screen) => {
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
          onSubmit={({ name, capacity }) =>
            send({
              path: category ? `categories/${category.id}` : "categories",
              method: category ? "PATCH" : "POST",
              body: { name, capacity: Number(capacity) },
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
          <TextField
            label="Guests"
            name="capacity"
            type="number"
            inputMode="numeric"
            defaultValue={category?.capacity ?? 2}
            min={1}
            max={20}
            required
          />
        </FieldsForm>
      ),
    });

  const columns: Column<Category>[] = [
    { key: "name", header: "Name", value: (row) => row.name, sortable: true, filter: "text" },
    { key: "capacity", header: "Guests", value: (row) => row.capacity, sortable: true },
    { key: "rooms", header: "Rooms", value: count, sortable: true },
  ];
  if (inventory.canManage) {
    columns.push({
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (row) => (
        <span className="flex gap-2">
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
      title="Room categories"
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
  <InventoryScreen>{(screen) => <Categories {...screen} />}</InventoryScreen>
);

export default CategoriesPage;
