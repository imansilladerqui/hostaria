import { BookingPage } from "@/features/booking/components/bookingPage";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.booking");

const ReservePage = async ({ params }: { params: Promise<{ slug: string }> }) => (
  <BookingPage slug={(await params).slug} />
);

export default ReservePage;
