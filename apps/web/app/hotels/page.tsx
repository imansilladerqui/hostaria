"use client";

import { Badge, Loading, Panel, Row } from "@hostaria/design-system";
import Link from "next/link";
import { useState } from "react";
import { api, type User } from "@/lib/api";
import { problem, success } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { HotelForm } from "@/modules/hotels/hotelForm";
import { ROLES, type Role } from "@/modules/hotels/team";

type Listed = { id: string; name: string; city: string; role: Role | null };

const HotelsPage = () => {
  const me = useData<User>("me");
  const hotels = useData<Listed[]>("hotels");
  const [busy, setBusy] = useState(false);

  if (!me.data || !hotels.data) return <Loading error={me.error ?? hotels.error} />;

  const create = async (hotel: object, form: HTMLFormElement) => {
    setBusy(true);
    try {
      await api("hotels", "POST", hotel);
      form.reset();
      success("Hotel created");
    } catch (cause) {
      problem(cause);
    }
    await hotels.reload();
    setBusy(false);
  };

  return (
    <Shell user={me.data} title="Hotels">
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title={me.data.isAdmin ? "All hotels" : "Your hotels"}>
          {hotels.data.length === 0 ? <p className="text-muted">There are no hotels yet.</p> : null}
          <div>
            {hotels.data.map((hotel) => (
              <Row key={hotel.id}>
                <span className="min-w-0 wrap-anywhere">
                  <Link href={`/hotels/${hotel.id}`} className="font-semibold underline">
                    {hotel.name}
                  </Link>
                  <span className="block text-muted">{hotel.city}</span>
                </span>
                {hotel.role ? <Badge>{ROLES[hotel.role]}</Badge> : null}
              </Row>
            ))}
          </div>
        </Panel>
        {me.data.isAdmin ? (
          <Panel title="Add a hotel">
            <HotelForm submit="Create hotel" busy={busy} onSubmit={create} />
          </Panel>
        ) : null}
      </div>
    </Shell>
  );
};

export default HotelsPage;
