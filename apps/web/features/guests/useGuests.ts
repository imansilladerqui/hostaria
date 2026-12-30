import { guestFullName } from "@hostaria/shared";
import { useDeferredValue, useState } from "react";
import { PAGE_SIZES } from "@/components/ui/pager";
import { useTranslation } from "@/lib/useTranslation";
import { documentLabel } from "./documentLabel";
import { useGuestPageQuery } from "./useGuestsQuery";

/**
 * Capa 2 · el registro de huéspedes. `useDeferredValue`: mientras escribes, la lista
 * anterior se queda en pantalla y la búsqueda va detrás, sin bloquear el teclado.
 */
export const useGuests = () => {
  const { t, intl } = useTranslation();
  const [q, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(PAGE_SIZES[0]);
  const deferred = useDeferredValue(q.trim());
  const query = useGuestPageQuery({ q: deferred, page, size });
  const total = query.data?.total ?? 0;
  const pages = size > 0 ? Math.max(1, Math.ceil(total / size)) : 1;
  const current = Math.min(page, pages);
  const shown = query.data?.guests.length ?? 0;
  const from = total === 0 ? 0 : size > 0 ? (current - 1) * size + 1 : 1;
  const date = new Intl.DateTimeFormat(intl, { dateStyle: "medium", timeZone: "UTC" });
  return {
    q,
    // Otra búsqueda empieza por la primera página.
    setQ: (value: string) => {
      setQuery(value);
      setPage(1);
    },
    pager: {
      page: current,
      pages,
      from,
      to: from === 0 ? 0 : from + shown - 1,
      total,
      onPage: setPage,
      size,
      onSize: (next: number) => {
        setSize(next);
        setPage(1);
      },
    },
    loading: query.isPending,
    searching: query.isFetching,
    guests: (query.data?.guests ?? []).map((guest) => ({
      id: guest.id,
      name: guestFullName(guest),
      document: documentLabel(guest, t),
      nationality: guest.nationality ?? "—",
      stays: guest.stays,
      // Anonimizada al cumplir el plazo legal: ya no se edita.
      editable: !guest.anonymized,
      lastStay: guest.lastStay
        ? {
            href: `/reservas/${guest.lastStay.reservationId}`,
            label: `${guest.lastStay.code} · ${date.format(new Date(`${guest.lastStay.checkIn}T00:00:00Z`))}`,
          }
        : null,
    })),
  };
};
