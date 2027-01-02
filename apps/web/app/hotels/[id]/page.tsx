"use client";

import { Loading, Panel } from "@hostaria/design-system";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api, type User } from "@/lib/api";
import { problem, success } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { HotelCrumbs } from "@/modules/hotels/hotelCrumbs";
import { type HotelFields, HotelForm } from "@/modules/hotels/hotelForm";
import { HotelTabs } from "@/modules/hotels/hotelTabs";
import { AppearancePanel } from "@/modules/platform/appearancePanel";

type Hotel = HotelFields & { canManage: boolean };

const HotelPage = () => {
  const { id } = useParams<{ id: string }>();
  const path = `hotels/${encodeURIComponent(id)}`;
  const me = useData<User>("me");
  const hotel = useData<Hotel>(path);
  const [busy, setBusy] = useState(false);

  if (!me.data || !hotel.data) return <Loading error={me.error ?? hotel.error} />;
  const { canManage } = hotel.data;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      problem(cause);
    }
    await hotel.reload();
    setBusy(false);
  };

  return (
    <Shell
      user={me.data}
      title={hotel.data.name}
      wide
      breadcrumbs={<HotelCrumbs id={id} hotel={hotel.data.name} />}
    >
      <HotelTabs id={id} />
      <Panel title="Details">
        {canManage ? (
          <HotelForm
            key={JSON.stringify([hotel.data.name, hotel.data.city])}
            hotel={hotel.data}
            submit="Save details"
            busy={busy}
            onSubmit={(fields) =>
              run(async () => {
                await api(path, "PATCH", fields);
                success("Details saved");
              })
            }
          />
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-group gap-y-near sm:grid-cols-[auto_1fr_auto_1fr]">
            <dt className="text-muted">City</dt>
            <dd>{hotel.data.city}</dd>
            <dt className="text-muted">Time zone</dt>
            <dd>{hotel.data.timezone}</dd>
            <dt className="text-muted">Currency</dt>
            <dd>{hotel.data.currency}</dd>
          </dl>
        )}
      </Panel>
      <AppearancePanel />
    </Shell>
  );
};

export default HotelPage;
