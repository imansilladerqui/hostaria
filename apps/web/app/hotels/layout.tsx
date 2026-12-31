import type { Metadata } from "next";
import type { ReactNode } from "react";

// The template is repeated: a plain title here would drop it from the screens below.
export const metadata: Metadata = { title: { default: "Hotels", template: "Hostaria - %s" } };

const Layout = ({ children }: { children: ReactNode }) => children;

export default Layout;
