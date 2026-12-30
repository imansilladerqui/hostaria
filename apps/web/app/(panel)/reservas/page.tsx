import { ReservationsListView } from "@/features/reservations/components/reservationsListView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.reservations");

const ReservationsPage = () => <ReservationsListView />;

export default ReservationsPage;
