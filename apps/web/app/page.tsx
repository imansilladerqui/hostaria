import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Home } from "@/modules/hotels/home";
import { Landing } from "@/modules/landing/landing";

const TITLE = "Hostaria - Free hotel management software";

/** The same test decides the page and its title. An expired session is sent to sign in by Home. */
const signedIn = async () => (await cookies()).has("hostaria_session");

export const generateMetadata = async (): Promise<Metadata> =>
  (await signedIn()) ? {} : { title: { absolute: TITLE }, alternates: { canonical: "/" } };

/** The front door: the product for who arrives, their own day for who is signed in. */
const HomePage = async () => ((await signedIn()) ? <Home /> : <Landing />);

export default HomePage;
