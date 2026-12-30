import {
  Building2,
  CalendarCheck,
  CalendarRange,
  Coins,
  FileText,
  LayoutDashboard,
  ListChecks,
  LogIn,
  type LucideIcon,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Spark } from "@/components/brand";
import { useMyHotelsQuery } from "@/features/myHotels/useMyHotelsQuery";
import { PLATFORM_SECTIONS, platformHref } from "@/features/platform/sections";
import type { TranslationKey } from "@/lib/i18n";
import { useSession } from "./useSession";

export type NavItem = {
  href: string;
  label: TranslationKey;
  icon: LucideIcon | typeof Spark;
  /** Apartados que el menú pinta debajo, sangrados (los de Plataforma). */
  children?: readonly NavItem[];
};

/** El mapa del panel, en el orden del menú. */
const NAV: readonly NavItem[] = [
  { href: "/resumen", label: "nav.overview", icon: LayoutDashboard },
  // La IA justo después del Resumen: lo segundo que se mira al empezar el turno.
  { href: "/hostaria", label: "nav.hostaria", icon: Spark },
  { href: "/planning", label: "nav.planning", icon: CalendarRange },
  { href: "/llegadas", label: "nav.arrivals", icon: LogIn },
  { href: "/reservas", label: "nav.reservations", icon: CalendarCheck },
  { href: "/huespedes", label: "nav.guests", icon: Users },
  { href: "/tarifas", label: "nav.rates", icon: Coins },
  { href: "/facturas", label: "nav.invoices", icon: FileText },
  { href: "/ajustes", label: "nav.settings", icon: Settings },
];

/** Mientras dirección no termine la Bienvenida, va la primera del menú. */
const WELCOME: NavItem = { href: "/bienvenida", label: "nav.welcome", icon: ListChecks };
const MY_HOTELS: NavItem = { href: "/mis-hoteles", label: "nav.myHotels", icon: Building2 };
const PLATFORM: NavItem = {
  href: "/plataforma",
  label: "nav.platform",
  icon: ShieldCheck,
  children: PLATFORM_SECTIONS.map((section) => ({
    href: platformHref(section.slug),
    label: `platform.tab.${section.key}` as const,
    icon: section.icon,
  })),
};
const severalHotels = (hotels: unknown[]) => hotels.length > 1;

/**
 * Capa 2 · lo que esta persona puede abrir, para el menú. Lo que tu rol no puede abrir no se
 * enseña (la API lo rechazaría).
 */
export const useNavigation = () => {
  const session = useSession();
  // «Mis hoteles» solo aparece para quien tiene más de uno.
  const hasSeveral =
    useMyHotelsQuery({ select: severalHotels, enabled: session.hasHotel && !session.support })
      .data ?? false;
  const hidden = new Set<TranslationKey>([
    // El chat y las propuestas: limpieza no los usa (la API se lo impide).
    ...(session.canEditReservations ? [] : (["nav.hostaria"] as const)),
    ...(session.canSeeGuests ? [] : (["nav.guests"] as const)),
    // Facturas: limpieza no ve importes.
    ...(session.canEditReservations ? [] : (["nav.invoices"] as const)),
  ]);
  // Admin de la plataforma sin hotel: su panel es la consola y nada más.
  if (!session.hasHotel) return [PLATFORM];
  const visible = NAV.filter((item) => !hidden.has(item.label));
  const welcome = !session.onboarded && session.canEditSettings ? [WELCOME] : [];
  // La consola, al final: es del equipo de hostar.ia, no del trabajo del hotel.
  const platform = session.platformAdmin ? [PLATFORM] : [];
  return [...welcome, ...(hasSeveral ? [MY_HOTELS] : []), ...visible, ...platform];
};
