"use client";

import { ChevronDown, LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/brand";
import { useUserLocaleSync } from "@/features/account/useAccountQuery";
import { HotelSwitcher } from "@/features/myHotels/components/hotelSwitcher";
import { type NavItem, useNavigation } from "@/features/session/navigation";
import { useNoHotelRedirect } from "@/features/session/noHotelRedirect";
import { useSessionSync } from "@/features/session/sessionSync";
import { useNavGroups } from "@/features/session/useNavGroups";
import { useSession } from "@/features/session/useSession";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";

export const Sidebar = ({
  collapsed,
  onToggle,
}: {
  /** Solo los iconos: el nombre de cada uno sale al pasar el ratón. */
  collapsed: boolean;
  onToggle: () => void;
}) => {
  const pathname = usePathname();
  const groups = useNavGroups();
  const session = useSession();
  const { t } = useTranslation();
  useSessionSync();
  useUserLocaleSync();
  useNoHotelRedirect();
  const nav = useNavigation();
  // Sin hotel (admin de la plataforma), su casa es la consola.
  const home = session.hasHotel ? "/resumen" : "/plataforma";

  const toggleLabel = t(collapsed ? "nav.showMenu" : "nav.hideMenu");
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <nav
      aria-label={t("nav.label")}
      className={cn(
        "flex min-w-0 flex-col gap-7 bg-sidebar px-3.5 py-5 text-sidebar-ink lg:min-h-screen",
        collapsed && "gap-4 lg:px-3",
      )}
    >
      <div
        className={cn(
          "flex items-center justify-between gap-1",
          collapsed && "lg:flex-col lg:gap-3",
        )}
      >
        <Link
          href={home}
          className={cn(
            "flex items-center gap-2.5 px-2.5 font-display text-[22px] font-bold tracking-tight text-white",
            collapsed && "lg:px-0",
          )}
        >
          <Logo size={30} />
          <span className={cn(collapsed && "lg:sr-only")}>
            hostar<span className="text-[#8c98f2]">.ia</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-label={toggleLabel}
          title={toggleLabel}
          className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#9aa3b5] transition-colors hover:bg-sidebar-hover hover:text-white"
        >
          <ToggleIcon aria-hidden="true" size={18} strokeWidth={1.8} />
        </button>
      </div>
      <ul className="flex flex-wrap gap-0.5 lg:flex-col lg:flex-nowrap">
        {nav.map((item) => (
          <li key={item.label} className="min-w-0">
            {item.children && item.href ? (
              <div className="flex items-center gap-0.5">
                <div className="min-w-0 flex-1">
                  <NavEntry item={item} pathname={pathname} iconOnly={collapsed} parent />
                </div>
                <button
                  type="button"
                  onClick={() => groups.toggle(item.href ?? "")}
                  aria-expanded={groups.isOpen(item.href)}
                  aria-label={t(groups.isOpen(item.href) ? "nav.collapse" : "nav.expand", {
                    section: t(item.label),
                  })}
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-lg text-[#9aa3b5] transition-colors hover:bg-sidebar-hover hover:text-white",
                    collapsed && "hidden",
                  )}
                >
                  <ChevronDown
                    aria-hidden="true"
                    size={16}
                    className={cn(
                      "transition-transform duration-150",
                      !groups.isOpen(item.href) && "-rotate-90",
                    )}
                  />
                </button>
              </div>
            ) : (
              <NavEntry item={item} pathname={pathname} iconOnly={collapsed} />
            )}
            {item.children && (!item.href || groups.isOpen(item.href)) && (
              // Los apartados de Plataforma, sangrados bajo ella.
              <ul
                className={cn(
                  "mt-0.5 flex gap-0.5",
                  collapsed
                    ? "flex-wrap lg:flex-col lg:flex-nowrap"
                    : "flex-col lg:ml-4 lg:border-l lg:border-white/10 lg:pl-2",
                )}
              >
                {item.children.map((child) => (
                  <li key={child.label}>
                    <NavEntry item={child} pathname={pathname} iconOnly={collapsed} small />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <div
        className={cn("mt-auto flex flex-col gap-3 px-2.5", collapsed && "lg:items-center lg:px-0")}
      >
        {session.hasHotel && !session.support && (
          <HotelSwitcher fallbackName={session.hotelName} compact={collapsed} />
        )}
        <div className={cn("flex items-center gap-1", collapsed && "lg:flex-col")}>
          {/* Tu nombre lleva a «Mi cuenta»: lo tuyo, separado de los Ajustes del hotel. */}
          <Link
            href="/mi-cuenta"
            title={collapsed ? `${session.userName} · ${t("nav.account")}` : undefined}
            aria-current={pathname.startsWith("/mi-cuenta") ? "page" : undefined}
            className={cn(
              "-ml-1.5 flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-sidebar-hover",
              pathname.startsWith("/mi-cuenta") && "bg-sidebar-active",
              collapsed && "ml-0 flex-none",
            )}
          >
            <Identity
              initials={session.initials}
              name={session.userName}
              detail={`${session.roleLabel} · ${t("nav.account")}`}
              iconOnly={collapsed}
            />
          </Link>
          <button
            type="button"
            onClick={session.logout}
            aria-label={t("nav.logout")}
            className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-sidebar-hover hover:text-white"
          >
            <LogOut aria-hidden="true" size={18} />
          </button>
        </div>
      </div>
    </nav>
  );
};

/** Tus iniciales, tu nombre y debajo el rol. */
const Identity = ({
  initials,
  name,
  detail,
  iconOnly,
}: {
  initials: string;
  name: string;
  detail: string;
  iconOnly: boolean;
}) => (
  <>
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-action text-[13px] font-semibold text-white"
    >
      {initials}
    </span>
    <span className={cn("flex min-w-0 flex-col leading-tight", iconOnly && "sr-only")}>
      <span className="truncate font-medium text-white">{name}</span>
      <span className="text-xs text-[#9aa3b5]">{detail}</span>
    </span>
  </>
);

/** Una entrada del menú. Sin `href`: aún no construida («pronto»), visible pero sin enlace. */
const NavEntry = ({
  item: { href, label, icon: Icon },
  pathname,
  iconOnly,
  parent = false,
  small = false,
}: {
  item: NavItem;
  pathname: string;
  /** El menú está plegado: el nombre queda para el lector de pantalla y al pasar el ratón. */
  iconOnly: boolean;
  /** Tiene apartados: se ilumina el apartado, no ella. */
  parent?: boolean;
  small?: boolean;
}) => {
  const { t } = useTranslation();
  const size = small ? 16 : 18;
  const inside = pathname.startsWith(href);
  const active = inside && !parent;
  return (
    <Link
      href={href}
      title={iconOnly ? t(label) : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-3 rounded-lg px-2.5 transition-colors duration-150 hover:bg-sidebar-hover hover:text-white",
        small ? "min-h-9 text-[13px]" : "min-h-10",
        iconOnly && "w-10 justify-center gap-0 px-0",
        active && "bg-sidebar-active font-semibold text-white",
        parent && inside && "font-semibold text-white",
      )}
    >
      <Icon aria-hidden="true" size={size} strokeWidth={1.8} className="shrink-0" />
      <span className={iconOnly ? "sr-only" : "truncate"}>{t(label)}</span>
    </Link>
  );
};
