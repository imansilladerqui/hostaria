import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

const sitemap = (): MetadataRoute.Sitemap => [
  { url: `${siteUrl()}/` },
  { url: `${siteUrl()}/login` },
];

export default sitemap;
