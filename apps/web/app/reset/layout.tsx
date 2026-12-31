import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "New password", robots: { index: false } };

const Layout = ({ children }: { children: ReactNode }) => children;

export default Layout;
