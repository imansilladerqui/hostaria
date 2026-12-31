"use client";

import { Breadcrumbs, type Crumb } from "@hostaria/design-system";
import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS: Record<string, string> = {
  team: "Team",
  rooms: "Rooms",
  categories: "Categories",
  prices: "Prices",
};

/** The way back from a hotel's settings. */
export const HotelCrumbs = ({ id, hotel }: { id: string; hotel: string }) => {
  const base = `/hotels/${encodeURIComponent(id)}`;
  // /hotels/<id>/<section>
  const section = usePathname().split("/")[3] ?? "";
  const trail: Crumb[] = [
    { label: "Hotels", href: "/hotels" },
    { label: hotel, href: `${base}` },
  ];
  const name = SECTIONS[section];
  if (name) trail.push({ label: name, href: `${base}/${section}` });
  // The screen being looked at is not a link to itself.
  const last = trail.length - 1;
  trail[last] = { label: trail[last]?.label ?? "" };
  return <Breadcrumbs items={trail} linkComponent={Link} />;
};
