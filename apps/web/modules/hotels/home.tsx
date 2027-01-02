"use client";

import { Loading } from "@hostaria/design-system";
import type { User } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useData } from "@/lib/useData";
import { Dashboard } from "@/modules/hotels/dashboard";
import type { Desk } from "@/modules/hotels/desk";
import { MenuScreen } from "@/modules/hotels/menuScreen";
import { PlatformDashboard } from "@/modules/hotels/platformDashboard";

export const Home = () => {
  const t = useT();
  const { data: user, error } = useData<User>("me");
  if (!user) return <Loading error={error} />;
  // Administrators see the platform; a hotel's people, their hotel.
  if (user.isAdmin) return <PlatformDashboard user={user} />;
  return (
    <MenuScreen<Desk> title={t("hotels.hello", { name: user.name })} source="desk">
      {(screen) => <Dashboard {...screen} />}
    </MenuScreen>
  );
};
