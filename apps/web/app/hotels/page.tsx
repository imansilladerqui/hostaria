"use client";

import { Badge, type Column, IconButton, Loading, Panel, Table } from "@hostaria/design-system";
import Link from "next/link";
import type { User } from "@/lib/api";
import { managed } from "@/lib/chosenHotel";
import type { T } from "@/lib/i18n";
import { useT } from "@/lib/i18n";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { AddHotel } from "@/modules/hotels/addHotel";
import { ROLES, type Role } from "@/modules/hotels/team";

type Listed = { id: string; name: string; city: string; role: Role | null };

const columnsOf = (t: T): Column<Listed>[] => [
  {
    key: "hotel",
    header: t("hotels.hotel"),
    value: (hotel) => hotel.name,
    render: (hotel) =>
      // Its settings are not for reception.
      managed(hotel) ? (
        <Link href={`/hotels/${hotel.id}`} className="font-semibold underline">
          {hotel.name}
        </Link>
      ) : (
        <b>{hotel.name}</b>
      ),
    sortable: true,
    filter: "text",
  },
  {
    key: "city",
    header: t("hotels.city"),
    value: (hotel) => hotel.city,
    sortable: true,
    filter: "text",
  },
  {
    key: "role",
    header: t("hotels.yourRole"),
    value: (hotel) => (hotel.role ? t(ROLES[hotel.role]) : ""),
    render: (hotel) => (hotel.role ? <Badge>{t(ROLES[hotel.role])}</Badge> : null),
  },
  {
    key: "actions",
    header: t("hotels.actions"),
    value: () => "",
    render: (hotel) => (
      <IconButton
        as={Link}
        href={`/hotels/${hotel.id}`}
        icon="open"
        label={t("hotels.open", { name: hotel.name })}
      />
    ),
  },
];

const HotelsPage = () => {
  const t = useT();
  const me = useData<User>("me");
  const hotels = useData<Listed[]>("hotels");
  if (!me.data || !hotels.data) return <Loading error={me.error ?? hotels.error} />;

  return (
    <Shell user={me.data} title={t("hotels.hotels")} wide>
      <Panel
        title={me.data.isAdmin ? t("hotels.allHotels") : t("hotels.yourHotels")}
        action={me.data.isAdmin ? <AddHotel onAdded={hotels.reload} /> : null}
      >
        <Table
          caption={t("hotels.hotels")}
          columns={columnsOf(t)}
          rows={hotels.data}
          rowKey={(hotel) => hotel.id}
          pageSize={20}
          empty={t("hotels.thereAreNoHotelsYet")}
        />
      </Panel>
    </Shell>
  );
};

export default HotelsPage;
