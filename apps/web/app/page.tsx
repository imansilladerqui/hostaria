import type { Metadata } from "next";
import { cookies } from "next/headers";
import { serverTexts } from "@/lib/serverLanguage";
import { Home } from "@/modules/hotels/home";
import { Landing } from "@/modules/landing/landing";

/** The same test decides the page and its title. An expired session is sent to sign in by Home. */
const signedIn = async () => (await cookies()).has("hostaria_session");

export const generateMetadata = async (): Promise<Metadata> =>
  (await signedIn())
    ? {}
    : {
        title: { absolute: (await serverTexts())("pages.freeSoftware") },
        alternates: { canonical: "/" },
      };

/** The front door: the product for who arrives, their own day for who is signed in. */
const HomePage = async () => ((await signedIn()) ? <Home /> : <Landing />);

export default HomePage;
