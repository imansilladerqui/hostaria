import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Online check-in" };

const Layout = ({ children }: { children: ReactNode }) => children;

export default Layout;
