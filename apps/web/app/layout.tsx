import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { Analytics } from "@/components/analytics";
import { BRAND } from "@/components/brand";
import { panelMessages } from "@/lib/i18n";
import { getLocale, getTranslator } from "@/lib/locale";
import { getMessages } from "@/lib/messages";
import { SITE_URL } from "@/lib/site";
import { Providers } from "./providers";
import "./globals.css";

// next/font descarga las fuentes al compilar y las sirve desde la propia web: sin peticiones a Google.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk" });

/**
 * La pestaña dice en qué pantalla estás: cada página pone su nombre y la plantilla añade la
 * marca («Reservas · hostar.ia»). Con varias pestañas abiertas, se distinguen de un vistazo.
 */
export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslator();
  const locale = await getLocale();
  return {
    // Base para convertir rutas en URLs absolutas (Open Graph, canonical).
    metadataBase: new URL(SITE_URL),
    applicationName: t("app.name"),
    title: { default: t("app.name"), template: `%s · ${t("app.name")}` },
    description: t("app.description"),
    // Cómo se ve un enlace compartido. La imagen la pone app/opengraph-image.tsx.
    openGraph: {
      type: "website",
      siteName: t("app.name"),
      description: t("app.description"),
      locale: locale === "es" ? "es_ES" : "en_GB",
    },
    twitter: { card: "summary_large_image" },
  };
};

/** Color de la barra del navegador en móvil: el mismo azul tinta que la barra lateral. */
export const viewport: Viewport = { themeColor: BRAND.ink };

const RootLayout = async ({ children }: { children: ReactNode }) => {
  // El idioma se decide en el servidor: el HTML llega ya traducido y con su `lang` correcto.
  const locale = await getLocale();
  const messages = panelMessages(await getMessages(locale));
  return (
    <html lang={locale} className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <body>
        <Providers locale={locale} messages={messages}>
          {children}
        </Providers>
        <Analytics />
      </body>
    </html>
  );
};

export default RootLayout;
