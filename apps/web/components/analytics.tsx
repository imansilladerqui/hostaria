"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import { useEffect } from "react";
import { GTM_ID, pageForAnalytics, track } from "@/lib/analytics";

/**
 * Carga GTM (solo si hay contenedor) y avisa de cada cambio de pantalla. En una app de
 * Next no hay recarga entre pantallas, así que GTM no las vería solo: se las contamos.
 * `afterInteractive`: el script llega después de que la página ya responde, no la frena.
 */
export const Analytics = () => {
  const pathname = usePathname();
  useEffect(() => {
    track({ event: "page_view", page: pageForAnalytics(pathname) });
  }, [pathname]);

  if (!GTM_ID) return null;
  return (
    <Script id="gtm" strategy="afterInteractive">
      {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer',${JSON.stringify(GTM_ID)});`}
    </Script>
  );
};
