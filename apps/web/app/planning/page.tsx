"use client";

import type { Desk } from "@/modules/hotels/desk";
import { MenuScreen } from "@/modules/hotels/menuScreen";
import { Planning } from "@/modules/hotels/planning";

const PlanningPage = () => (
  <MenuScreen<Desk> title="Planning" source="desk">
    {(screen) => <Planning {...screen} />}
  </MenuScreen>
);

export default PlanningPage;
