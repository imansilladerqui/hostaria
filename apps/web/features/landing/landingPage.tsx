import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { JsonLd } from "@/components/jsonLd";
import { LOCALE_COOKIE, type Messages } from "@/lib/i18n";
import { getMessages } from "@/lib/messages";
import { SITE_URL } from "@/lib/site";
import { Landing } from "./components/landing";
import type { LandingCopy, LandingLocale, LandingTexts } from "./landingTypes";
import { PRICE_PER_ROOM } from "./pricing";

/** Los textos de la landing: llegan planos («landing.hero.title») y aquí toman la forma que usa la página. */
/** De la jornada: el check-in online aún no está. */

type Tree = { [key: string]: Tree | string } | Tree[];

/** `{"landing.faq.items.0.0": "…"}` → `{ faq: { items: [["…"]] } }`. Los números, listas. */
const unflatten = (messages: Messages, prefix: string) => {
  const root: Tree = {};
  for (const [key, text] of Object.entries(messages)) {
    if (!key.startsWith(prefix)) continue;
    const path = key.slice(prefix.length).split(".");
    let node = root as Record<string, unknown>;
    path.forEach((part, index) => {
      if (index === path.length - 1) {
        node[part] = text;
        return;
      }
      node[part] ??= /^\d+$/.test(path[index + 1] ?? "") ? [] : {};
      node = node[part] as Record<string, unknown>;
    });
  }
  return root;
};

const landingCopy = (messages: Messages): LandingCopy => {
  const texts = unflatten(messages, "landing.") as unknown as LandingTexts;
  return {
    ...texts,
    day: {
      ...texts.day,
      rows: texts.day.rows.map(([time = "", before = "", after = ""]) => ({ time, before, after })),
    },
  };
};

const PATH: Record<LandingLocale, string> = { es: "/", en: "/en" };

/**
 * Título, descripción y hreflang de cada idioma. hreflang le dice a Google «esta página
 * existe también en inglés, aquí»: así enseña / a quien busca en castellano y /en al resto,
 * en vez de tratarlas como contenido duplicado. `x-default` es la que sirve si no encaja ninguno.
 */
export const landingMetadata = async (locale: LandingLocale): Promise<Metadata> => {
  const { title, description } = landingCopy(await getMessages(locale)).meta;
  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: PATH[locale],
      languages: { es: PATH.es, en: PATH.en, "x-default": PATH.es },
    },
    openGraph: {
      title,
      description,
      url: PATH[locale],
      locale: locale === "es" ? "es_ES" : "en_GB",
    },
  };
};

/** Qué es hostar.ia, dicho en el idioma de los buscadores. */
const software = (locale: LandingLocale, description: string) => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "hostar.ia",
  url: `${SITE_URL}${PATH[locale]}`,
  applicationCategory: "BusinessApplication",
  applicationSubCategory: "Property Management System",
  operatingSystem: "Web",
  inLanguage: locale,
  description,
  offers: {
    "@type": "Offer",
    priceSpecification: {
      "@type": "UnitPriceSpecification",
      price: PRICE_PER_ROOM,
      priceCurrency: "EUR",
      unitText: "habitación y mes",
      valueAddedTaxIncluded: false,
    },
  },
});

const API_URL = process.env.API_URL ?? "http://localhost:4001";

/**
 * ¿La cookie sigue abriendo una sesión? Se lo pregunta a la API, porque una cookie vieja
 * (sesión caducada o cerrada) también existe. Si la API no contesta, se enseña la landing:
 * la portada nunca depende de que el panel funcione.
 */
const panelHome = async (): Promise<string | null> => {
  const session = (await cookies()).get("hostaria_session");
  if (!session) return null;
  try {
    const response = await fetch(`${API_URL}/api/auth/me`, {
      headers: { cookie: `hostaria_session=${session.value}` },
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return null;
    const me = (await response.json()) as { hotel: unknown };
    // Un admin de la plataforma sin hotel no tiene Resumen: su casa es la consola.
    return me.hotel ? "/resumen" : "/plataforma";
  } catch {
    return null;
  }
};

/** La portada. Con una sesión viva, quien entra en / quiere su panel, no la publicidad. */
export const LandingPage = async ({ locale }: { locale: LandingLocale }) => {
  const home = await panelHome();
  if (home) redirect(home);
  // Quien eligió inglés (en la landing o en Mi cuenta) y entra por / va a la portada en inglés.
  // Los buscadores no llevan cookie: siguen viendo / en castellano y /en en inglés.
  if (locale === "es" && (await cookies()).get(LOCALE_COOKIE)?.value === "en") redirect("/en");
  const copy = landingCopy(await getMessages(locale));
  return (
    <>
      <JsonLd data={software(locale, copy.meta.description)} />
      <Landing locale={locale} copy={copy} />
    </>
  );
};
