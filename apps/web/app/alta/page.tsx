import type { Metadata } from "next";
import { SignupForm } from "@/features/signup/components/signupForm";
import { getTranslator } from "@/lib/locale";

/** Un enlace de alta es privado: que ningún buscador lo indexe aunque alguien lo publique. */
export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslator())("title.signup"),
  robots: { index: false, follow: false },
});

const SignupPage = () => <SignupForm />;

export default SignupPage;
