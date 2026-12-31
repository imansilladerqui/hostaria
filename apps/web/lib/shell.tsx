"use client";

import { AppShell } from "@hostaria/design-system";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { api, type User } from "./api";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/hotels", label: "Hotels" },
  { href: "/activity", label: "Activity log" },
];
const ADMIN_LINKS = [{ href: "/admins", label: "Administrators" }];

const logout = async () => {
  await api("session", "DELETE").catch(() => undefined);
  window.location.assign("/login");
};

/** The menu entry a screen belongs to: a hotel's screens are still "Hotels". */
const section = (path: string) =>
  [...LINKS, ...ADMIN_LINKS].find((link) => link.href !== "/" && path.startsWith(`${link.href}/`))
    ?.href ?? path;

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
    links={user.isAdmin ? [...LINKS, ...ADMIN_LINKS] : LINKS}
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
