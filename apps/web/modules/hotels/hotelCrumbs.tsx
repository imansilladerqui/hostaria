"use client";

import { Breadcrumbs, type Crumb } from "@hostaria/design-system";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Key } from "@/lib/i18n";
import { useT } from "@/lib/i18n";

const SECTIONS: Record<string, Key> = {
  team: "hotels.team",
  rooms: "hotels.rooms",
  categories: "hotels.categories",
  prices: "hotels.prices",
};

/** The way back from a hotel's settings. */
export const HotelCrumbs = ({ id, hotel }: { id: string; hotel: string }) => {
  const t = useT();
  const base = `/hotels/${encodeURIComponent(id)}`;
  // /hotels/<id>/<section>
  const section = usePathname().split("/")[3] ?? "";
  const trail: Crumb[] = [
    { label: t("hotels.hotels"), href: "/hotels" },
    { label: hotel, href: `${base}` },
  ];
  const name = SECTIONS[section];
  if (name) trail.push({ label: t(name), href: `${base}/${section}` });
  // The screen being looked at is not a link to itself.
  const last = trail.length - 1;
  trail[last] = { label: trail[last]?.label ?? "" };
  return <Breadcrumbs items={trail} linkComponent={Link} />;
};
