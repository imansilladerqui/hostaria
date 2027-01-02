import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/** Only the way in is public: everything behind the sign-in stays out of search. */
const PRIVATE = [
  "/account",
  "/activity",
  "/admins",
  "/traces",
  "/api/",
  "/arrivals",
  "/bookings",
  "/checkin",
  "/connect",
  "/guests",
  "/hostaria",
  "/hotels",
  "/invitation",
  "/mcp",
  "/oauth/",
  "/planning",
  "/reset",
];

const robots = (): MetadataRoute.Robots => ({
  rules: { userAgent: "*", allow: "/", disallow: PRIVATE },
  sitemap: `${siteUrl()}/sitemap.xml`,
});

export default robots;
