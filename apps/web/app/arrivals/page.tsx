"use client";

import { Arrivals, type CheckinDesk } from "@/modules/checkin/arrivals";
import { MenuScreen } from "@/modules/hotels/menuScreen";

const ArrivalsPage = () => (
  <MenuScreen<CheckinDesk> title="Online check-in" source="checkin">
    {(screen) => <Arrivals {...screen} />}
  </MenuScreen>
);

export default ArrivalsPage;
