import { Toaster } from "@hostaria/design-system";
import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { DESCRIPTION, siteUrl } from "@/lib/site";
import "./globals.css";

// next/font downloads the fonts at build time and serves them from this site: no calls to Google.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk" });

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
export const viewport: Viewport = { themeColor: "#121826" };

const RootLayout = async ({ children }: { children: ReactNode }) => {
  // Each page is built per request: its scripts carry that request's nonce (see `proxy.ts`).
  await connection();
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
};

export default RootLayout;
