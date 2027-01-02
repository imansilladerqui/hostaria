"use client";

import { type Column, IconButton, Panel, Table, TextField } from "@hostaria/design-system";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useT } from "@/lib/i18n";
import { FieldsForm } from "@/modules/hotels/fieldsForm";
import { HotelScreen, type Screen } from "@/modules/hotels/hotelScreen";
import { type Category, type Inventory, money, toPrice } from "@/modules/hotels/inventory";

const Prices = ({ data: inventory, busy, ask }: Screen<Inventory>) => {
  const t = useT();
  const { currency } = inventory;
  const edit = (category: Category) =>
    ask({
      title: t("hotels.priceOf", { name: category.name }),
      fields: (send) => (
        <FieldsForm
          submit={t("hotels.savePrice")}
          busy={busy}
          onSubmit={({ price }) =>
            send({
              path: `categories/${category.id}/price`,
              method: "PUT",
              body: { price: toPrice(price) },
              done: t("hotels.priceSaved"),
            })
          }
        >
          <TextField
            label={t("hotels.pricePerNight2", { currency })}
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
    {
      key: "name",
      header: t("hotels.category"),
      value: (row) => row.name,
      sortable: true,
      filter: "text",
    },
    {
      key: "price",
      header: t("hotels.pricePerNight"),
      value: (row) => row.price ?? 0,
      render: (row) => money(row.price, currency),
      sortable: true,
    },
  ];
  if (inventory.canManage) {
    columns.push({
      key: "actions",
      header: t("hotels.actions"),
      value: () => "",
      render: (row) => (
        <IconButton
          icon="open"
          label={t("hotels.setThePriceOf", { name: row.name })}
          onClick={() => edit(row)}
        />
      ),
    });
  }

  return (
    <Panel description={t("hotels.whatANightCostsIn")}>
      <Table
        caption={t("hotels.defaultPrices")}
        columns={columns}
        rows={inventory.categories}
        rowKey={(row) => row.id}
        pageSize={20}
        empty={t("hotels.addACategoryFirst")}
        emptyAction={<Link href={`/hotels/${id}/categories`}>{t("hotels.goToCategories")}</Link>}
      />
    </Panel>
  );
};

const PricesPage = () => (
  <HotelScreen<Inventory> source="inventory">{(screen) => <Prices {...screen} />}</HotelScreen>
);

export default PricesPage;
