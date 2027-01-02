"use client";

import { Wordmark } from "@hostaria/design-system";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { DESCRIPTION, siteUrl } from "@/lib/site";
import { ExampleBuilding } from "./building";
import { ExampleProposal } from "./proposal";

/* Only what the product does today. */
const DOES = [
  {
    title: "landing.theDayAtTheDesk",
    text: "landing.bookingsArrivalsAndDeparturesGuest",
  },
  {
    title: "landing.theHotelAsABuilding",
    text: "landing.everyRoomOnItsFloor",
  },
  {
    title: "landing.eachPersonTheirPart",
    text: "landing.managersSetCategoriesRoomsPrices",
  },
] as const;

const SIGN_IN =
  "inline-flex h-control w-fit items-center rounded-control px-section font-semibold transition-colors";

/** The product for who has not signed in: what search engines and assistants read too. */
export const Landing = () => {
  const t = useT();
  const about = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "hostar.ia",
    description: DESCRIPTION,
    url: siteUrl(),
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
  };

  return (
    <div className="min-h-dvh bg-surface">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: our own constants, with "<" escaped
        dangerouslySetInnerHTML={{ __html: JSON.stringify(about).replaceAll("<", "\\u003c") }}
      />
      <div className="bg-sidebar text-white">
        <header className="mx-auto flex max-w-6xl items-center justify-between gap-group px-section py-group">
          <Wordmark size={32} onDark />
          <Link href="/login" className={`${SIGN_IN} border border-ai-line hover:bg-sidebar-hover`}>
            {t("landing.signIn")}
          </Link>
        </header>
      </div>
      <main>
        <div className="bg-sidebar text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-page px-section pt-page pb-band lg:grid-cols-[1fr_1.1fr]">
            <div className="flex animate-rise flex-col gap-section">
              <h1 className="font-display text-4xl font-bold tracking-tight text-balance sm:text-5xl">
                {t("landing.seeYourWholeHotelFloor")}
              </h1>
              <p className="max-w-prose text-title text-sidebar-ink">
                <span translate="no">{t("landing.hostarIa")}</span>{" "}
                {t("landing.isFreeHotelManagementSoftware")}
              </p>
            </div>
            <ExampleBuilding />
          </div>
        </div>

        <section
          aria-label={t("landing.whatItDoes")}
          className="mx-auto max-w-6xl px-section py-band"
        >
          <dl className="grid gap-page md:grid-cols-3">
            {DOES.map((each) => (
              <div
                key={each.title}
                className="flex flex-col gap-near border-t-2 border-ink pt-group"
              >
                <dt className="font-display text-heading font-semibold">{t(each.title)}</dt>
                <dd className="max-w-prose text-muted">{t(each.text)}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mx-auto grid max-w-6xl items-center gap-page px-section pb-band md:grid-cols-2">
          <div className="flex flex-col gap-item">
            <h2 className="font-display text-hero font-bold tracking-tight text-balance">
              {t("landing.aiProposesYouDecide")}
            </h2>
            <p className="max-w-prose text-muted">{t("landing.connectYourAssistantAndAsk")}</p>
          </div>
          <ExampleProposal />
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-group px-section py-section">
          <p className="text-muted">{t("landing.accountsAreByInvitation")}</p>
          <Link href="/login" className={`${SIGN_IN} bg-action text-white hover:bg-action-hover`}>
            {t("landing.signIn")}
          </Link>
        </div>
      </footer>
    </div>
  );
};
