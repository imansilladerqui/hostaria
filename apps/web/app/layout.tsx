import { Toaster } from "@hostaria/design-system";
import type { Metadata, Viewport } from "next";
import { Manrope, Sora } from "next/font/google";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { LanguageProvider } from "@/lib/languageProvider";
import { messagesFor } from "@/lib/messages";
import { requestLanguage, serverTexts } from "@/lib/serverLanguage";
import { siteUrl } from "@/lib/site";
import { THEME_COOKIE, themeOf } from "@/lib/theme";
import "./globals.css";

// next/font downloads the fonts at build time and serves them from this site: no calls to Google.
const body = Manrope({ subsets: ["latin"], variable: "--font-body" });
const heading = Sora({ subsets: ["latin"], variable: "--font-heading" });

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await serverTexts();
  const description = t("pages.description");
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: t("pages.home"), template: "Hostaria - %s" },
    description,
    applicationName: "hostar.ia",
    openGraph: {
      type: "website",
      siteName: "hostar.ia",
      title: "hostar.ia",
      description,
      locale: (await requestLanguage()) === "es" ? "es_ES" : "en_GB",
    },
  };
};
export const viewport: Viewport = { themeColor: "#17132f" };

const RootLayout = async ({ children }: { children: ReactNode }) => {
  // Each page is built per request: its scripts carry that request's nonce (see `proxy.ts`).
  await connection();
  const theme = themeOf((await cookies()).get(THEME_COOKIE)?.value);
  const language = await requestLanguage();
  return (
    <html lang={language} data-theme={theme} className={`${body.variable} ${heading.variable}`}>
      <body>
        <LanguageProvider
          locale={language}
          messages={messagesFor(language)}
          timeZone="Europe/Madrid"
        >
          {children}
          <Toaster />
        </LanguageProvider>
      </body>
    </html>
  );
};

export default RootLayout;
