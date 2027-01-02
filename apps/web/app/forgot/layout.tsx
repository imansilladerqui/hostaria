import type { ReactNode } from "react";
import { titled } from "@/lib/titled";

export const generateMetadata = titled("pages.forgotYourPassword");

const Layout = ({ children }: { children: ReactNode }) => children;

export default Layout;
