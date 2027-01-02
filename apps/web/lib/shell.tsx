"use client";

import { AppShell, type NavLink } from "@hostaria/design-system";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { api, type User } from "./api";
import { chosenHotel, managed, rememberHotel } from "./chosenHotel";
import { CommandPalette } from "./commandPalette";
import { useData } from "./useData";

const HOME: NavLink = { href: "/", label: "Home", icon: "home" };
/** The daily work, most used first. */
const LINKS: NavLink[] = [
  { href: "/hostaria", label: "hostar.ia", icon: "ai" },
  { href: "/planning", label: "Planning", icon: "planning" },
  { href: "/bookings", label: "Bookings", icon: "bookings" },
  { href: "/arrivals", label: "Online check-in", icon: "checkIn" },
  { href: "/guests", label: "Guests", icon: "guests" },
];
/** The platform's own, which hotel staff never see. */
const ADMIN_LINKS: NavLink[] = [
  { href: "/admins", label: "Administrators", icon: "admins" },
  { href: "/traces", label: "AI usage", icon: "traces" },
];
const ACTIVITY: NavLink = { href: "/activity", label: "Activity", icon: "activity" };

const logout = async () => {
  await api("session", "DELETE").catch(() => undefined);
  window.location.assign("/login");
};

/** Whether the platform turned the AI off for the hotel: then it is not in the menu. */
const useAiOff = (hotelId: string | undefined) => {
  const [off, setOff] = useState<string>();
  useEffect(() => {
    if (!hotelId) return;
    // The menu does not depend on it: if it cannot be asked, the entry simply stays.
    api<{ off?: boolean }>(`hotels/${hotelId}/assistant/status`)
      .then((status) => setOff(status?.off ? hotelId : undefined))
      .catch(() => undefined);
  }, [hotelId]);
  return Boolean(hotelId) && off === hotelId;
};

/**
 * The hotel part of the menu: the daily work and then its settings, for who manages it.
 * Administrators only see it once inside a hotel.
 */
const useHotelLinks = (path: string, isAdmin: boolean) => {
  const hotels = useData<{ id: string; name: string; role?: string | null }[]>("hotels");
  const visited = /^\/hotels\/([^/]+)/.exec(path)?.[1];
  const hotel = chosenHotel(hotels.data ?? [], visited);
  useEffect(() => {
    if (visited) rememberHotel(visited);
  }, [visited]);
  const aiOff = useAiOff(hotel?.id);
  const inside = ["/hotels/", "/planning", "/bookings", "/guests", "/arrivals", "/hostaria"].some(
    (start) => path.startsWith(start),
  );
  if (isAdmin && !inside) return { links: [] };
  const settings: NavLink[] =
    hotel && managed(hotel)
      ? [{ href: `/hotels/${hotel.id}`, label: "Settings", icon: "settings" }]
      : [];
  const daily = aiOff ? LINKS.filter((link) => link.href !== "/hostaria") : LINKS;
  return { links: [...daily, ...settings], hotelId: hotel?.id };
};

/** The menu entry a screen belongs to. */
const section = (path: string, links: { href: string }[]) => {
  // Every screen of a hotel's settings belongs to the Settings entry.
  if (path.startsWith("/hotels/")) {
    return links.find((link) => link.href.startsWith("/hotels/"))?.href ?? path;
  }
  return links.find((link) => link.href !== "/" && path.startsWith(`${link.href}/`))?.href ?? path;
};

/** The design system's frame, wired to this app's routes and session. */
export const Shell = ({
  user,
  title,
  breadcrumbs,
  wide,
  children,
}: {
  user: User;
  title: string;
  breadcrumbs?: ReactNode;
  /** Uses the whole screen beside the menu. */
  wide?: boolean;
  children: ReactNode;
}) => {
  const path = usePathname();
  const hotel = useHotelLinks(path, Boolean(user.isAdmin));
  const links = [HOME, ...hotel.links, ...(user.isAdmin ? ADMIN_LINKS : []), ACTIVITY];
  return (
    <AppShell
      links={links}
      currentPath={section(path, links)}
      userName={user.name}
      userImage={user.avatarUrl}
      userHref="/account"
      onSignOut={logout}
      title={title}
      breadcrumbs={breadcrumbs}
      wide={wide}
      linkComponent={Link}
    >
      {children}
      <CommandPalette links={links} hotelId={hotel.hotelId} />
    </AppShell>
  );
};
