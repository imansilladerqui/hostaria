import type { MyHotel } from "@hostaria/shared";
import type { TranslationKey } from "@/lib/i18n";

/** Funciones puras de «Mis hoteles»: se prueban sin React ni red. */

export const occupancy = (hotel: Pick<MyHotel, "rooms" | "occupiedTonight">) =>
  hotel.rooms === 0 ? 0 : Math.min(1, hotel.occupiedTonight / hotel.rooms);

/** Lo que pide atención: una clave de texto (la vista la traduce), su número y su tono. */
type HotelIssue = { key: TranslationKey; count?: number; tone: "danger" | "pending" };

/** Lo que pide atención en un hotel, como lo diría quien lo dirige. */
export const hotelIssues = (hotel: MyHotel): HotelIssue[] => {
  const issues: HotelIssue[] = [];
  if (hotel.withoutRoom > 0)
    issues.push({ tone: "danger", key: "myHotels.issue.withoutRoom", count: hotel.withoutRoom });
  if (hotel.missingPrices > 0)
    issues.push({
      tone: "danger",
      key: "myHotels.issue.missingPrices",
      count: hotel.missingPrices,
    });
  if (hotel.rooms > 0 && hotel.occupiedTonight > hotel.rooms)
    issues.push({ tone: "pending", key: "myHotels.issue.overbooked" });
  return issues;
};

/** Primero lo que pide atención; a igualdad, por nombre. */
export const sortHotels = (hotels: MyHotel[]) =>
  [...hotels].sort(
    (a, b) => hotelIssues(b).length - hotelIssues(a).length || a.name.localeCompare(b.name, "es"),
  );

/** Las cifras de todos los hoteles juntas. El dinero solo se suma si todos usan la misma moneda. */
export const portfolioTotals = (hotels: MyHotel[]) => {
  const rooms = hotels.reduce((sum, hotel) => sum + hotel.rooms, 0);
  const occupied = hotels.reduce((sum, hotel) => sum + hotel.occupiedTonight, 0);
  const currencies = new Set(hotels.map((hotel) => hotel.currency));
  return {
    occupancy: rooms === 0 ? 0 : Math.min(1, occupied / rooms),
    arrivals: hotels.reduce((sum, hotel) => sum + hotel.arrivals, 0),
    revenueCents:
      currencies.size === 1 ? hotels.reduce((sum, hotel) => sum + hotel.revenueCents, 0) : null,
    currency: currencies.size === 1 ? [...currencies][0] : null,
    pending: hotels.reduce((sum, hotel) => sum + hotelIssues(hotel).length, 0),
  };
};

export const initials = (name: string) =>
  name
    .replace(/[_-]/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

/** Un color por hotel, siempre el mismo para el mismo hotel: se reconoce de un vistazo. */
const HOTEL_COLORS = ["bg-action", "bg-leave", "bg-ok-ink", "bg-stay"] as const;
export const hotelColor = (id: string) => {
  const sum = [...id].reduce((total, char) => total + char.charCodeAt(0), 0);
  return HOTEL_COLORS[sum % HOTEL_COLORS.length];
};
