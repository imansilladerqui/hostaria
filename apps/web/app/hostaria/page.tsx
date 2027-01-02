"use client";

import { Chat, type Talk } from "@/modules/assistant/chat";
import { MenuScreen } from "@/modules/hotels/menuScreen";

const HostariaPage = () => (
  <MenuScreen<Talk> title="hostar.ia" source="assistant">
    {(screen) => <Chat {...screen} />}
  </MenuScreen>
);

export default HostariaPage;
