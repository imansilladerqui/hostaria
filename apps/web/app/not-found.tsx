import Link from "next/link";
import { Logo, Spark } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";
import { getTranslator, pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.notFound");

/**
 * La 404 de toda la app. Mismo lenguaje que el resto: el logo, la tipografía de títulos,
 * los colores del panel y la chispa (la firma). La salida, al Resumen.
 * `noindex`: Next ya responde 404 a los buscadores, y así no la guardan.
 */
const NotFound = async () => {
  const t = await getTranslator();
  return (
    <main className="grid min-h-screen place-items-center bg-ground px-4">
      <div className="flex w-full max-w-md animate-rise flex-col gap-6 rounded-panel border border-line bg-surface p-8">
        <Link
          href="/resumen"
          className="flex items-center gap-2.5 font-display text-xl font-bold tracking-tight"
        >
          <Logo size={32} />
          <span>
            hostar<span className="text-action">.ia</span>
          </span>
        </Link>
        <div className="flex flex-col gap-2">
          <span className="flex items-center gap-1.5 text-xs font-bold text-action">
            <Spark size={12} className="text-ai" />
            {t("notFound.code")}
          </span>
          <h1 className="font-display text-3xl font-semibold">{t("notFound.heading")}</h1>
          <p className="leading-relaxed text-subtle">{t("notFound.body")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/resumen" className={buttonVariants({ variant: "primary" })}>
            {t("notFound.home")}
          </Link>
        </div>
      </div>
    </main>
  );
};

export default NotFound;
