"use client";

import { Loading, Panel } from "@hostaria/design-system";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import type { User } from "@/lib/api";
import { chosenHotel, rememberHotel } from "@/lib/chosenHotel";
import { useT } from "@/lib/i18n";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { HotelPicker } from "./hotelPicker";
import { HotelScreen, type Screen } from "./hotelScreen";

/**
 * A working screen reached from the main menu. With one hotel it opens on it; with several, one is
 * chosen above and remembered on this browser.
 */
export const MenuScreen = <T extends { name: string }>({
  title,
  source,
  children,
}: {
  title: string;
  source: "desk" | "checkin" | "assistant";
  children: (screen: Screen<T> & { hotelId: string }) => ReactNode;
}) => {
  const t = useT();
  const me = useData<User>("me");
  const hotels = useData<{ id: string; name: string }[]>("hotels");
  const [chosen, setChosen] = useState<string>();

  if (!me.data || !hotels.data) return <Loading error={me.error ?? hotels.error} />;

  const hotel = chosenHotel(hotels.data, chosen);
  if (!hotel) {
    return (
      <Shell user={me.data} title={title} wide>
        <Panel title={t("hotels.noHotelYet")}>
          <p className="text-muted">
            {me.data.isAdmin ? (
              <>
                {t("hotels.youNeedAHotelFirst")} <Link href="/">{t("hotels.home")}</Link>.
              </>
            ) : (
              t("hotels.youAreNotInAny")
            )}
          </p>
        </Panel>
      </Shell>
    );
  }

  const choose = (id: string) => {
    rememberHotel(id);
    setChosen(id);
  };
  const top =
    hotels.data.length > 1 ? (
      <HotelPicker hotels={hotels.data} value={hotel.id} onChange={choose} />
    ) : (
      <p className="text-muted">{hotel.name}</p>
    );

  return (
    // Keyed by hotel: nothing of the previous one is left on screen.
    <HotelScreen<T>
      key={hotel.id}
      source={source}
      outside={{ hotelId: hotel.id, title, top: () => top }}
    >
      {(screen) => children({ ...screen, hotelId: hotel.id })}
    </HotelScreen>
  );
};
