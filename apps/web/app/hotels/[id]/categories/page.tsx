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
import { useT } from "@/lib/i18n";
import { FieldsForm } from "@/modules/hotels/fieldsForm";
import { HotelScreen, type Screen } from "@/modules/hotels/hotelScreen";
import type { Category, Inventory } from "@/modules/hotels/inventory";

const Categories = ({ data: inventory, busy, run, ask }: Screen<Inventory>) => {
  const t = useT();
  const [removing, setRemoving] = useState<Category>();
  const count = (category: Category) =>
    inventory.rooms.filter((room) => room.categoryId === category.id).length;

  const edit = (category?: Category) =>
    ask({
      title: category ? t("hotels.edit", { name: category.name }) : t("hotels.addCategory"),
      fields: (send) => (
        <FieldsForm
          submit={category ? t("hotels.saveCategory") : t("hotels.addCategory")}
          busy={busy}
          onSubmit={({ name, rooms }) =>
            send({
              path: category ? `categories/${category.id}` : "categories",
              method: category ? "PATCH" : "POST",
              body: category ? { name } : { name, rooms: Number(rooms) },
              done: category ? t("hotels.categorySaved") : t("hotels.categoryAdded"),
            })
          }
        >
          <TextField
            label={t("hotels.name")}
            name="name"
            autoComplete="off"
            defaultValue={category?.name}
            maxLength={60}
            required
          />
          {category ? null : (
            <TextField
              label={t("hotels.rooms")}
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
    {
      key: "name",
      header: t("hotels.name"),
      value: (row) => row.name,
      sortable: true,
      filter: "text",
    },
    { key: "rooms", header: t("hotels.rooms"), value: count, sortable: true },
  ];
  if (inventory.canManage) {
    columns.push({
      key: "actions",
      header: t("hotels.actions"),
      value: () => "",
      render: (row) => (
        <span className="flex gap-near">
          <IconButton
            icon="open"
            label={t("hotels.edit", { name: row.name })}
            onClick={() => edit(row)}
          />
          <IconButton
            icon="remove"
            tone="danger"
            label={t("hotels.remove", { name: row.name })}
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
            {t("hotels.addCategory")}
          </Button>
        ) : null
      }
    >
      <Table
        caption={t("hotels.roomCategories")}
        columns={columns}
        rows={inventory.categories}
        rowKey={(row) => row.id}
        pageSize={20}
        empty={t("hotels.noCategoriesYet")}
        emptyAction={
          inventory.canManage ? (
            <Button onClick={() => edit()}>{t("hotels.addYourFirstCategory")}</Button>
          ) : null
        }
      />
      {removing ? (
        <ConfirmModal
          title={t("hotels.removeTheCategory", { name: removing.name })}
          description={t("hotels.onlyACategoryWithNo")}
          confirm={t("hotels.removeCategory")}
          onClose={() => setRemoving(undefined)}
          onConfirm={() => {
            setRemoving(undefined);
            run({
              path: `categories/${removing.id}`,
              method: "DELETE",
              done: t("hotels.categoryRemoved"),
            });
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
