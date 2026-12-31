import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Connect an application" };

const Layout = ({ children }: { children: ReactNode }) => children;

export default Layout;
