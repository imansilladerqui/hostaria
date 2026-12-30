import { redirect } from "next/navigation";
import { PLATFORM_SECTIONS, platformHref } from "@/features/platform/sections";

/** /plataforma a secas lleva al primer apartado: las solicitudes de la web. */
const PlatformPage = () => redirect(platformHref(PLATFORM_SECTIONS[0].slug));

export default PlatformPage;
