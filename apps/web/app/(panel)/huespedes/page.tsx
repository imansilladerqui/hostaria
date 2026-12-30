import { GuestsView } from "@/features/guests/components/guestsView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.guests");

const GuestsPage = () => <GuestsView />;

export default GuestsPage;
