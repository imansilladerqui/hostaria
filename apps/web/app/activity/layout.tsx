import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Activity log" };

const Layout = ({ children }: { children: ReactNode }) => children;

export default Layout;
