"use client";

import { type Column, IconButton, Panel, Table, TextField } from "@hostaria/design-system";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FieldsForm } from "@/modules/hotels/fieldsForm";
import { HotelScreen, type Screen } from "@/modules/hotels/hotelScreen";
import { type Category, type Inventory, money, toPrice } from "@/modules/hotels/inventory";

const Prices = ({ data: inventory, busy, ask }: Screen<Inventory>) => {
  const { currency } = inventory;
  const edit = (category: Category) =>
    ask({
      title: `Price of ${category.name}`,
      fields: (send) => (
        <FieldsForm
          submit="Save price"
          busy={busy}
          onSubmit={({ price }) =>
            send({
              path: `categories/${category.id}/price`,
              method: "PUT",
              body: { price: toPrice(price) },
              done: "Price saved",
            })
          }
        >
          <TextField
            label={`Price per night (${currency})`}
            name="price"
            type="number"
            inputMode="decimal"
            defaultValue={category.price ?? ""}
            min={0.01}
            max={1000000}
            step={0.01}
          />
        </FieldsForm>
      ),
    });

  const { id } = useParams<{ id: string }>();
  const columns: Column<Category>[] = [
    { key: "name", header: "Category", value: (row) => row.name, sortable: true, filter: "text" },
    {
      key: "price",
      header: "Price per night",
      value: (row) => row.price ?? 0,
      render: (row) => money(row.price, currency),
      sortable: true,
    },
  ];
  if (inventory.canManage) {
    columns.push({
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (row) => (
        <IconButton icon="open" label={`Set the price of ${row.name}`} onClick={() => edit(row)} />
      ),
    });
  }

  return (
    <Panel description="What a night costs in each category. A room can have a price of its own.">
      <Table
        caption="Default prices"
        columns={columns}
        rows={inventory.categories}
        rowKey={(row) => row.id}
        pageSize={20}
        empty="Add a category first."
        emptyAction={<Link href={`/hotels/${id}/categories`}>Go to categories</Link>}
      />
    </Panel>
  );
};

const PricesPage = () => (
  <HotelScreen<Inventory> source="inventory">{(screen) => <Prices {...screen} />}</HotelScreen>
);

export default PricesPage;
