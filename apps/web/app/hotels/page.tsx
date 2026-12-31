"use client";

import {
  Badge,
  Button,
  type Column,
  IconButton,
  Loading,
  Modal,
  Panel,
  Table,
} from "@hostaria/design-system";
import Link from "next/link";
import { useState } from "react";
import { api, type User } from "@/lib/api";
import { success } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { HotelForm } from "@/modules/hotels/hotelForm";
import { ROLES, type Role } from "@/modules/hotels/team";

type Listed = { id: string; name: string; city: string; role: Role | null };

const COLUMNS: Column<Listed>[] = [
  {
    key: "hotel",
    header: "Hotel",
    value: (hotel) => hotel.name,
    render: (hotel) => (
      <Link href={`/hotels/${hotel.id}`} className="font-semibold underline">
        {hotel.name}
      </Link>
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
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string>();

  if (!me.data || !hotels.data) return <Loading error={me.error ?? hotels.error} />;

  const create = async (hotel: object) => {
    setBusy(true);
    setError(undefined);
    try {
      await api("hotels", "POST", hotel);
      setAdding(false);
      success("Hotel created");
      await hotels.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
    }
    setBusy(false);
  };

  return (
    <Shell user={me.data} title="Hotels">
      <Panel
        title={me.data.isAdmin ? "All hotels" : "Your hotels"}
        action={
          me.data.isAdmin ? (
            <Button variant="primary" onClick={() => setAdding(true)}>
              Add hotel
            </Button>
          ) : null
        }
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
      {adding ? (
        <Modal
          title="Add a hotel"
          error={error}
          onClose={() => {
            setAdding(false);
            setError(undefined);
          }}
        >
          <HotelForm submit="Create hotel" busy={busy} onSubmit={create} />
        </Modal>
      ) : null}
    </Shell>
  );
};

export default HotelsPage;
