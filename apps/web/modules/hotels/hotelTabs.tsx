"use client";

import { Tabs } from "@hostaria/design-system";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** The screens of a hotel. */
export const HotelTabs = ({ id }: { id: string }) => {
  const base = `/hotels/${encodeURIComponent(id)}`;
  return (
    <Tabs
      label="Hotel"
      currentPath={usePathname()}
      linkComponent={Link}
      tabs={[
        { href: base, label: "Overview" },
        { href: `${base}/team`, label: "Team" },
        { href: `${base}/rooms`, label: "Rooms" },
        { href: `${base}/categories`, label: "Categories" },
        { href: `${base}/prices`, label: "Prices" },
      ]}
    />
  );
};
