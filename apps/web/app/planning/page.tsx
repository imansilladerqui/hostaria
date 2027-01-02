"use client";

import { useT } from "@/lib/i18n";
import type { Desk } from "@/modules/hotels/desk";
import { MenuScreen } from "@/modules/hotels/menuScreen";
import { Planning } from "@/modules/hotels/planning";

const PlanningPage = () => {
  const t = useT();
  return (
    <MenuScreen<Desk> title={t("planning.planning")} source="desk">
      {(screen) => <Planning {...screen} />}
    </MenuScreen>
  );
};

export default PlanningPage;
