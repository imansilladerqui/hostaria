"use client";

import { Badge, type Column, IconButton, Loading, Panel, Table } from "@hostaria/design-system";
import Link from "next/link";
import type { User } from "@/lib/api";
import { managed } from "@/lib/chosenHotel";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { AddHotel } from "@/modules/hotels/addHotel";
import { ROLES, type Role } from "@/modules/hotels/team";

type Listed = { id: string; name: string; city: string; role: Role | null };

const COLUMNS: Column<Listed>[] = [
  {
    key: "hotel",
    header: "Hotel",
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
  { key: "city", header: "City", value: (hotel) => hotel.city, sortable: true, filter: "text" },
  {
    key: "role",
    header: "Your role",
    value: (hotel) => (hotel.role ? ROLES[hotel.role] : ""),
    render: (hotel) => (hotel.role ? <Badge>{ROLES[hotel.role]}</Badge> : null),
  },
  {
    key: "actions",
    header: "Actions",
    value: () => "",
    render: (hotel) => (
      <IconButton as={Link} href={`/hotels/${hotel.id}`} icon="open" label={`Open ${hotel.name}`} />
    ),
  },
];

const HotelsPage = () => {
  const me = useData<User>("me");
  const hotels = useData<Listed[]>("hotels");
  if (!me.data || !hotels.data) return <Loading error={me.error ?? hotels.error} />;

  return (
    <Shell user={me.data} title="Hotels" wide>
      <Panel
        title={me.data.isAdmin ? "All hotels" : "Your hotels"}
        action={me.data.isAdmin ? <AddHotel onAdded={hotels.reload} /> : null}
      >
        <Table
          caption="Hotels"
          columns={COLUMNS}
          rows={hotels.data}
          rowKey={(hotel) => hotel.id}
          pageSize={20}
          empty="There are no hotels yet."
        />
      </Panel>
    </Shell>
  );
};

export default HotelsPage;
