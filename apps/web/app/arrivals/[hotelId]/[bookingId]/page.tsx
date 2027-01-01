"use client";

import { useParams } from "next/navigation";
import { Registration } from "@/modules/checkin/registration";

const RegistrationPage = () => {
  const { hotelId, bookingId } = useParams<{ hotelId: string; bookingId: string }>();
  return <Registration hotelId={hotelId} bookingId={bookingId} />;
};

export default RegistrationPage;
