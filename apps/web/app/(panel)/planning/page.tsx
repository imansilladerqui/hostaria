import { PlanningView } from "@/features/planning/components/planningView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.planning");

const PlanningPage = () => <PlanningView />;

export default PlanningPage;
