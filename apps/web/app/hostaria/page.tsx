"use client";

import { useT } from "@/lib/i18n";
import { Chat, type Talk } from "@/modules/assistant/chat";
import { MenuScreen } from "@/modules/hotels/menuScreen";

const HostariaPage = () => {
  const t = useT();
  return (
    <MenuScreen<Talk> title={t("common.hostarIa")} source="assistant">
      {(screen) => <Chat {...screen} />}
    </MenuScreen>
  );
};

export default HostariaPage;
