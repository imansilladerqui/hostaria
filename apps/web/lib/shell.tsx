"use client";

import { AppShell } from "@hostaria/design-system";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { api, type User } from "./api";
import { chosenHotel, managed, rememberHotel } from "./chosenHotel";
import { useData } from "./useData";

const HOME = { href: "/", label: "Home" };
/** The daily work, under the hotel's own entry. */
const LINKS = [
  { href: "/planning", label: "Planning" },
  { href: "/bookings", label: "Bookings" },
  { href: "/guests", label: "Guests" },
  { href: "/arrivals", label: "Online check-in" },
];
/** The platform's own, which hotel staff never see. */
const ADMIN_LINKS = [{ href: "/admins", label: "Administrators" }];
const ACTIVITY = { href: "/activity", label: "Activity" };

const logout = async () => {
  await api("session", "DELETE").catch(() => undefined);
  window.location.assign("/login");
};

/**
 * The hotel part of the menu: its settings under its name, for who manages it, and the daily work.
 * Administrators only see it once inside a hotel.
 */
const useHotelLinks = (path: string, isAdmin: boolean) => {
  const hotels = useData<{ id: string; name: string; role?: string | null }[]>("hotels");
  const visited = /^\/hotels\/([^/]+)/.exec(path)?.[1];
  const hotel = chosenHotel(hotels.data ?? [], visited);
  useEffect(() => {
    if (visited) rememberHotel(visited);
  }, [visited]);
  const inside = ["/hotels/", "/planning", "/bookings", "/guests", "/arrivals"].some((start) =>
    path.startsWith(start),
  );
  if (isAdmin && !inside) return [];
  const settings =
    hotel && managed(hotel) ? [{ href: `/hotels/${hotel.id}`, label: hotel.name }] : [];
  return [...settings, ...LINKS];
};

/** The menu entry a screen belongs to. */
const section = (path: string, links: { href: string }[]) => {
  // Every screen of a hotel's settings belongs to the entry with its name.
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
  const links = [HOME, ...hotel, ...(user.isAdmin ? ADMIN_LINKS : []), ACTIVITY];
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
    </AppShell>
  );
};
