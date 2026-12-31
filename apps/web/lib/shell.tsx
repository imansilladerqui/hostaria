"use client";

import { AppShell } from "@hostaria/design-system";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { api, type User } from "./api";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/hotels", label: "Hotels" },
];
const ADMIN_LINKS = [{ href: "/admins", label: "Administrators" }];
/** Last in the menu for everyone. */
const ACTIVITY = { href: "/activity", label: "Activity" };

const logout = async () => {
  await api("session", "DELETE").catch(() => undefined);
  window.location.assign("/login");
};

/** The menu entry a screen belongs to: a hotel's screens are still "Hotels". */
const section = (path: string) =>
  [...LINKS, ...ADMIN_LINKS, ACTIVITY].find(
    (link) => link.href !== "/" && path.startsWith(`${link.href}/`),
  )?.href ?? path;

/** The design system's frame, wired to this app's routes and session. */
export const Shell = ({
  user,
  title,
  children,
}: {
  user: User;
  title: string;
  children: ReactNode;
}) => (
  <AppShell
    links={[...LINKS, ...(user.isAdmin ? ADMIN_LINKS : []), ACTIVITY]}
    currentPath={section(usePathname())}
    userName={user.name}
    userImage={user.avatarUrl}
    userHref="/account"
    onSignOut={logout}
    title={title}
    linkComponent={Link}
  >
    {children}
  </AppShell>
);
