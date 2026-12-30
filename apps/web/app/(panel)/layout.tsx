import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AnnouncementBar } from "@/components/announcementBar";
import { PanelShell } from "@/components/panelShell";
import { SupportBar } from "@/features/support/components/supportBar";
import { MENU_COOKIE } from "@/lib/menuCookie";

/** Todo el panel es privado: que ningún buscador lo indexe aunque encuentre un enlace. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** El grupo (panel) comparte barra lateral sin añadir "/panel" a la URL. */
const PanelLayout = async ({ children }: { children: ReactNode }) => (
  <PanelShell initialCollapsed={(await cookies()).get(MENU_COOKIE)?.value === "collapsed"}>
    <SupportBar />
    <AnnouncementBar />
    {children}
  </PanelShell>
);

export default PanelLayout;
