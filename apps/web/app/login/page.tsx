import { JsonLd } from "@/components/jsonLd";
import { pageMetadata } from "@/lib/locale";
import { SITE_URL } from "@/lib/site";
import { LoginForm } from "./loginForm";

export const generateMetadata = pageMetadata("title.login");

/** Qué es hostar.ia, dicho en el idioma de los buscadores: una aplicación de negocio gratuita. */
const SOFTWARE = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "hostar.ia",
  url: SITE_URL,
  applicationCategory: "BusinessApplication",
  applicationSubCategory: "Property Management System",
  operatingSystem: "Web",
  inLanguage: ["es", "en"],
  description:
    "La IA que te ayuda con tu hotel: planning, reservas, tarifas, huéspedes y check-in.",
  offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
};

const LoginPage = () => (
  <>
    <JsonLd data={SOFTWARE} />
    <LoginForm />
  </>
);

export default LoginPage;
