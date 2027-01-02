"use client";

import { type AnchorHTMLAttributes, type ComponentType, type ReactNode, useState } from "react";
import { Logo, Wordmark } from "./brand.js";
import { Avatar } from "./identity.js";
import { useT } from "./language.js";
import { NavIcon, type NavIconName } from "./navIcon.js";

export type NavLink = { href: string; label: string; icon?: NavIconName };
type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

const Anchor = (props: LinkProps) => <a {...props} />;

/** Remembered on this browser. Each screen mounts its own frame, so it is read at once. */
const STORED = "hostaria:sidebar";
const wasCollapsed = () => {
  try {
    return localStorage.getItem(STORED) === "collapsed";
  } catch {
    return false;
  }
};

/** The panel frame: the ink sidebar (a top bar on narrow screens) and the screen. */
export const AppShell = ({
  links,
  currentPath,
  userName,
  userImage,
  userHref,
  onSignOut,
  title,
  breadcrumbs,
  wide,
  linkComponent: LinkComponent = Anchor,
  children,
}: {
  links: NavLink[];
  currentPath: string;
  userName: string;
  userImage?: string;
  /** Where the person's name leads: their own account. */
  userHref: string;
  onSignOut: () => void;
  title: string;
  /** Above the title, on screens nested under another. */
  breadcrumbs?: ReactNode;
  /** For working screens: the whole width, not a reading column. */
  wide?: boolean;
  /** The app's router link, such as Next's `Link`. Plain anchors by default. */
  linkComponent?: ComponentType<LinkProps>;
  children: ReactNode;
}) => {
  const t = useT();
  const [collapsed, setCollapsed] = useState(wasCollapsed);
  const toggle = () => {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(STORED, collapsed ? "open" : "collapsed");
    } catch {
      // Without storage it still works, until the screen changes.
    }
  };
  // Narrow screens show a top bar, which has nothing to fold.
  const hidden = collapsed ? "lg:sr-only" : "";
  const centred = collapsed ? "lg:justify-center lg:px-0" : "";
  const item =
    "group flex min-h-control-sm items-center gap-item rounded-chip px-item transition-colors hover:bg-sidebar-hover hover:text-white";
  const moving = "transition-transform duration-200 ease-out-soft group-hover:scale-115";

  return (
    <div
      // Read by whatever is laid out beside the menu.
      className={`grid min-h-screen grid-rows-[auto_1fr] transition-[grid-template-columns] duration-200 ease-out-soft lg:grid-cols-[var(--sidebar-width)_minmax(0,1fr)] lg:grid-rows-1 ${collapsed ? "[--sidebar-width:72px]" : "[--sidebar-width:256px]"}`}
    >
      <a
        href="#main"
        className="sr-only rounded-control bg-surface font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-10 focus:px-group focus:py-near"
      >
        {t("ds.skipToContent")}
      </a>
      <div className="flex min-w-0 flex-col gap-group bg-sidebar px-group py-group text-sidebar-ink lg:sticky lg:top-0 lg:h-screen lg:gap-page lg:py-section">
        <div
          className={`flex items-center justify-between gap-near ${collapsed ? "lg:flex-col" : ""}`}
        >
          <LinkComponent
            href="/"
            aria-label={t("ds.hostarIaHome")}
            className={`rounded-chip px-item text-white ${centred}`}
          >
            <span className={collapsed ? "lg:hidden" : ""}>
              <Wordmark size={30} onDark />
            </span>
            {collapsed ? (
              <span className="hidden lg:block">
                <Logo size={36} />
              </span>
            ) : null}
          </LinkComponent>
          <button
            type="button"
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-label={collapsed ? t("ds.expandMenu") : t("ds.collapseMenu")}
            title={collapsed ? t("ds.expandMenu") : t("ds.collapseMenu")}
            className="hidden size-control-sm shrink-0 cursor-pointer items-center justify-center rounded-chip transition-colors hover:bg-sidebar-hover hover:text-white lg:flex"
          >
            <NavIcon
              name="collapse"
              className={`transition-transform duration-200 ${collapsed ? "rotate-180" : ""}`}
            />
          </button>
        </div>
        <nav aria-label={t("ds.main")}>
          <ul className="flex flex-wrap gap-hair lg:flex-col">
            {links.map((link) => (
              <li key={link.href}>
                <LinkComponent
                  href={link.href}
                  aria-current={currentPath === link.href ? "page" : undefined}
                  title={collapsed ? link.label : undefined}
                  className={`${item} aria-[current=page]:bg-sidebar-active aria-[current=page]:font-semibold aria-[current=page]:text-white ${centred}`}
                >
                  {link.icon ? <NavIcon name={link.icon} className={moving} /> : null}
                  <span className={link.icon ? hidden : ""}>{link.label}</span>
                </LinkComponent>
              </li>
            ))}
          </ul>
        </nav>
        <div
          className={`flex items-center gap-item px-tight lg:mt-auto ${collapsed ? "lg:flex-col lg:px-0" : ""}`}
        >
          <LinkComponent
            href={userHref}
            aria-current={currentPath === userHref ? "page" : undefined}
            title={t("ds.myAccount")}
            className={`${item} min-w-0 flex-1 px-near font-medium text-white aria-[current=page]:bg-sidebar-active ${collapsed ? "lg:flex-none" : ""}`}
          >
            {/* A ring keeps the avatar apart from the highlight of the screen one is on. */}
            <span className="flex shrink-0 rounded-full group-aria-[current=page]:ring-2 group-aria-[current=page]:ring-white">
              <Avatar name={userName} src={userImage} />
            </span>
            <span className={`truncate ${hidden}`}>{userName}</span>
          </LinkComponent>
          <button
            type="button"
            onClick={onSignOut}
            title={t("ds.signOut")}
            className={`${item} cursor-pointer`}
          >
            <NavIcon name="signOut" className={collapsed ? "hidden lg:block" : "hidden"} />
            <span className={hidden}>{t("ds.signOut")}</span>
          </button>
        </div>
      </div>
      <main
        id="main"
        className={`mx-auto flex w-full min-w-0 flex-col gap-section px-group py-section *:animate-rise lg:px-page lg:py-page ${wide ? "" : "max-w-6xl"}`}
      >
        {breadcrumbs}
        <h1 className="font-display text-hero font-bold tracking-tight text-balance">{title}</h1>
        {children}
      </main>
    </div>
  );
};
