import { Toaster } from "@hostaria/design-system";
import type { Metadata, Viewport } from "next";
import { Manrope, Sora } from "next/font/google";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { DESCRIPTION, siteUrl } from "@/lib/site";
import { THEME_COOKIE, themeOf } from "@/lib/theme";
import "./globals.css";

// next/font downloads the fonts at build time and serves them from this site: no calls to Google.
const body = Manrope({ subsets: ["latin"], variable: "--font-body" });
const heading = Sora({ subsets: ["latin"], variable: "--font-heading" });

export const generateMetadata = (): Metadata => ({
  metadataBase: new URL(siteUrl()),
  title: { default: "Hostaria - Home", template: "Hostaria - %s" },
  description: DESCRIPTION,
  applicationName: "hostar.ia",
  openGraph: {
    type: "website",
    siteName: "hostar.ia",
    title: "hostar.ia",
    description: DESCRIPTION,
    locale: "en_GB",
  },
});
export const viewport: Viewport = { themeColor: "#17132f" };

const RootLayout = async ({ children }: { children: ReactNode }) => {
  // Each page is built per request: its scripts carry that request's nonce (see `proxy.ts`).
  await connection();
  const theme = themeOf((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en" data-theme={theme} className={`${body.variable} ${heading.variable}`}>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
};

export default RootLayout;
