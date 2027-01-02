import { Wordmark } from "@hostaria/design-system";
import Link from "next/link";
import { DESCRIPTION, siteUrl } from "@/lib/site";
import { ExampleBuilding } from "./building";
import { ExampleProposal } from "./proposal";

/* Only what the product does today. */
const DOES = [
  {
    title: "The day at the desk",
    text: "Bookings, arrivals and departures, guest records, check-in and check-out, charges and payments by cash, card or transfer.",
  },
  {
    title: "The hotel as a building",
    text: "Every room on its floor, two weeks of occupancy above them, and a stay moved to another room in two presses.",
  },
  {
    title: "Each person, their part",
    text: "Managers set categories, rooms, prices and the team. Reception runs the day. Sign in with a passkey.",
  },
];

const SIGN_IN =
  "inline-flex h-control w-fit items-center rounded-control px-section font-semibold transition-colors";

/** The product for who has not signed in: what search engines and assistants read too. */
export const Landing = () => {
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
            Sign in
          </Link>
        </header>
      </div>
      <main>
        <div className="bg-sidebar text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-page px-section pt-page pb-screen lg:grid-cols-[1fr_1.1fr]">
            <div className="flex animate-rise flex-col gap-section">
              <h1 className="font-display text-4xl font-bold tracking-tight text-balance sm:text-5xl">
                See your whole hotel, floor by floor
              </h1>
              <p className="max-w-prose text-title text-sidebar-ink">
                <span translate="no">hostar.ia</span> is free hotel management software. Work from
                the screen, an AI assistant or the terminal.
              </p>
            </div>
            <ExampleBuilding />
          </div>
        </div>

        <section aria-label="What it does" className="mx-auto max-w-6xl px-section py-screen">
          <dl className="grid gap-page md:grid-cols-3">
            {DOES.map((each) => (
              <div
                key={each.title}
                className="flex flex-col gap-near border-t-2 border-ink pt-group"
              >
                <dt className="font-display text-heading font-semibold">{each.title}</dt>
                <dd className="max-w-prose text-muted">{each.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mx-auto grid max-w-6xl items-center gap-page px-section pb-screen md:grid-cols-2">
          <div className="flex flex-col gap-item">
            <h2 className="font-display text-hero font-bold tracking-tight text-balance">
              AI proposes. You decide.
            </h2>
            <p className="max-w-prose text-muted">
              Connect your assistant and ask it for changes. What it proposes waits on screen until
              a person confirms it.
            </p>
          </div>
          <ExampleProposal />
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-group px-section py-section">
          <p className="text-muted">Accounts are by invitation.</p>
          <Link href="/login" className={`${SIGN_IN} bg-action text-white hover:bg-action-hover`}>
            Sign in
          </Link>
        </div>
      </footer>
    </div>
  );
};
