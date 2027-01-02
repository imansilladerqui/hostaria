import type { Metadata } from "next";
import type { ReactNode } from "react";
import { serverTexts } from "@/lib/serverLanguage";

// The template is repeated: a plain title here would drop it from the screens below.
export const generateMetadata = async (): Promise<Metadata> => ({
  title: { default: (await serverTexts())("pages.hotels"), template: "Hostaria - %s" },
});

const Layout = ({ children }: { children: ReactNode }) => children;

export default Layout;
