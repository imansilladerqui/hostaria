"use client";

import { useT } from "@/lib/i18n";
import { Arrivals, type CheckinDesk } from "@/modules/checkin/arrivals";
import { MenuScreen } from "@/modules/hotels/menuScreen";

const ArrivalsPage = () => {
  const t = useT();
  return (
    <MenuScreen<CheckinDesk> title={t("checkin.onlineCheckIn")} source="checkin">
      {(screen) => <Arrivals {...screen} />}
    </MenuScreen>
  );
};

export default ArrivalsPage;
