import { ReservationDetailView } from "@/features/reservations/components/reservationDetailView";
import { pageMetadata } from "@/lib/locale";

export const generateMetadata = pageMetadata("title.reservation");

/** En Next 16 `params` es una promesa: la ruta se resuelve en el servidor y la ficha pide los datos en el cliente. */
const ReservationPage = async (props: PageProps<"/reservas/[id]">) => {
  const { id } = await props.params;
  return <ReservationDetailView id={id} />;
};

export default ReservationPage;
