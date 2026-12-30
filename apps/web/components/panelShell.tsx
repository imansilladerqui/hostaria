"use client";

import { type ReactNode, useState } from "react";
import { MENU_COOKIE } from "@/lib/menuCookie";
import { cn } from "@/lib/utils";
import { Sidebar } from "./sidebar";

const YEAR_SECONDS = 60 * 60 * 24 * 365;

/** El marco del panel: el menú lateral, que se pliega y deja solo los iconos, y la pantalla. */
export const PanelShell = ({
  initialCollapsed,
  children,
}: {
  initialCollapsed: boolean;
  children: ReactNode;
}) => {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    // biome-ignore lint/suspicious/noDocumentCookie: Cookie Store API aún no está en todos los navegadores.
    document.cookie = `${MENU_COOKIE}=${next ? "collapsed" : "open"}; path=/; max-age=${YEAR_SECONDS}; samesite=lax`;
  };
  return (
    <div
      data-app-shell
      className={cn(
        "grid min-h-screen",
        collapsed ? "lg:grid-cols-[64px_minmax(0,1fr)]" : "lg:grid-cols-[256px_minmax(0,1fr)]",
      )}
    >
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <main className="flex min-w-0 flex-col gap-5 px-4 py-6 lg:px-8 lg:py-7">{children}</main>
    </div>
  );
};
