import type { Metadata } from "next";
import { OnlineCheckinForm } from "@/features/checkin/components/onlineCheckinForm";
import { getTranslator } from "@/lib/locale";

/** El enlace es de una persona: que ningún buscador lo indexe. */
export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslator())("title.onlineCheckin"),
  robots: { index: false, follow: false },
});

const CheckinPage = () => <OnlineCheckinForm />;

export default CheckinPage;
