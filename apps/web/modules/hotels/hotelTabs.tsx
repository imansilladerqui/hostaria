"use client";

import { Tabs } from "@hostaria/design-system";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { managed, rememberHotel } from "@/lib/chosenHotel";
import { useT } from "@/lib/i18n";
import { useData } from "@/lib/useData";
import { type HotelName, HotelPicker } from "./hotelPicker";

/** The same section of another hotel. */
const Switcher = ({
  hotels,
  id,
  section,
}: {
  hotels: HotelName[];
  id: string;
  section: string;
}) => {
  const router = useRouter();
  return (
    <HotelPicker
      hotels={hotels}
      value={id}
      onChange={(next) => {
        rememberHotel(next);
        router.push(`/hotels/${encodeURIComponent(next)}${section}`);
      }}
    />
  );
};

/** A hotel's settings. The daily work is in the main menu. */
export const HotelTabs = ({ id }: { id: string }) => {
  const t = useT();
  const base = `/hotels/${encodeURIComponent(id)}`;
  const current = usePathname();
  // Only the hotels whose settings you may open.
  const hotels = (useData<HotelName[]>("hotels").data ?? []).filter(managed);
  return (
    <>
      {hotels.length > 1 ? (
        <Switcher hotels={hotels} id={id} section={current.slice(base.length)} />
      ) : null}
      <Tabs
        label={t("hotels.hotel")}
        currentPath={current}
        linkComponent={Link}
        tabs={[
          { href: base, label: t("hotels.overview") },
          { href: `${base}/team`, label: t("hotels.team") },
          { href: `${base}/rooms`, label: t("hotels.rooms") },
          { href: `${base}/categories`, label: t("hotels.categories") },
          { href: `${base}/prices`, label: t("hotels.prices") },
          { href: `${base}/documents`, label: t("hotels.documents") },
          { href: `${base}/import`, label: t("hotels.import") },
        ]}
      />
    </>
  );
};
