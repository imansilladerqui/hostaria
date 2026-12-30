import { useRouter } from "next/navigation";
import { useState } from "react";
import { ROLE_KEYS } from "@/features/session/roles";
import { wholeMoney } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import {
  hotelColor,
  hotelIssues,
  initials,
  occupancy,
  portfolioTotals,
  sortHotels,
} from "./myHotels";
import { useMyHotelsQuery, useSwitchHotel } from "./useMyHotelsQuery";

/** Capa 2 · «Mis hoteles»: la lista ya masticada y cambiar de hotel. */
export const useMyHotels = () => {
  const query = useMyHotelsQuery();
  const switchMutation = useSwitchHotel();
  const router = useRouter();
  const { t, intl } = useTranslation();
  const percent = (value: number) => t("common.percent", { value: Math.round(value * 100) });
  const list = query.data ?? [];

  const hotels = sortHotels(list).map((hotel) => ({
    ...hotel,
    initials: initials(hotel.name),
    color: hotelColor(hotel.id),
    roleLabel: t(ROLE_KEYS[hotel.role]),
    occupancy: occupancy(hotel),
    occupancyLabel: percent(occupancy(hotel)),
    revenue: wholeMoney(hotel.revenueCents, hotel.currency, intl),
    issues: hotelIssues(hotel).map((issue) => ({
      ...issue,
      text: t(issue.key, issue.count === undefined ? undefined : { count: issue.count }),
    })),
  }));
  const totals = portfolioTotals(list);

  return {
    loading: query.isPending,
    isError: query.isError,
    retry: () => query.refetch(),
    hotels,
    current: hotels.find((hotel) => hotel.current) ?? null,
    /** Con un solo hotel no hay nada que elegir: ni selector ni «Mis hoteles». */
    hasSeveral: list.length > 1,
    totals: {
      occupancy: percent(totals.occupancy),
      arrivals: totals.arrivals,
      revenue:
        totals.revenueCents === null || totals.currency === null
          ? null
          : wholeMoney(totals.revenueCents, totals.currency, intl),
      pending: totals.pending,
    },
    switching: switchMutation.isPending,
    switchTo: (hotelId: string) =>
      switchMutation.mutate(hotelId, { onSuccess: () => router.push("/resumen") }),
  };
};

export type MyHotelsState = ReturnType<typeof useMyHotels>;

/** Capa 2 · el selector de la barra lateral: lo mismo, más abrir y cerrar la lista. */
export const useHotelSwitcher = () => {
  const myHotels = useMyHotels();
  const [open, setOpen] = useState(false);
  return {
    ...myHotels,
    open,
    toggle: () => setOpen((value) => !value),
    close: () => setOpen(false),
    pick: (hotelId: string, current: boolean) => {
      setOpen(false);
      if (!current) myHotels.switchTo(hotelId);
    },
  };
};
