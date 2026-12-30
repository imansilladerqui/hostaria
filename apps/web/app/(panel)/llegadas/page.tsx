import { ArrivalsView } from "@/features/guests/components/arrivalsView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.arrivals");

const ArrivalsPage = () => <ArrivalsView />;

export default ArrivalsPage;
