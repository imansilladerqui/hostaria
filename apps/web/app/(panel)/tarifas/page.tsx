import { RatesView } from "@/features/rates/components/ratesView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.rates");

const RatesPage = () => <RatesView />;

export default RatesPage;
