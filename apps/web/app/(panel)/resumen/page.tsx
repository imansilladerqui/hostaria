import { OverviewView } from "@/features/overview/components/overviewView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.overview");

const OverviewPage = () => <OverviewView />;

export default OverviewPage;
