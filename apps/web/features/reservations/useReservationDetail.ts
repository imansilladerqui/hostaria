import { daysBetween, todayIn } from "@hostaria/shared";
import { useState } from "react";
import { stayHref } from "@/features/planning/planningLink";
import { sourceLabel } from "@/features/planning/planningReservation";
import { useHotelQuery } from "@/features/planning/usePlanningQuery";
import { describePolicy } from "@/features/rates/ratesForms";
import { useSession } from "@/features/session/useSession";
import { RESERVATION_TOUR, stepsFor } from "@/features/tour/tourSteps";
import { useTour } from "@/features/tour/useTour";
import { money } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import { roomsOfType, sellableTypes } from "./newReservation";
import {
  canCancel,
  cancellationInfo,
  type GuestValues,
  guestChanges,
  guestValues,
  isOpen,
  type MoveValues,
  moveChanges,
  movePreview,
  moveValues,
  parseGuest,
  parseMove,
  STATUS_KEYS,
  STATUS_TONES,
  updateMoveValues,
} from "./reservationDetail";
import {
  useRatePlansQuery,
  useRoomsQuery,
  useRoomTypesQuery,
  useStayRatesQuery,
} from "./useNewReservationQuery";
import {
  useCancelReservation,
  useMoveReservationFromDetail,
  useReservationQuery,
  useUpdateReservation,
} from "./useReservationQuery";

/** Capa 2 · ficha de reserva: leer, cambiar datos del huésped, mover y cancelar. */
export const useReservationDetail = (id: string) => {
  const session = useSession();
  const { t, intl } = useTranslation();
  const longDate = new Intl.DateTimeFormat(intl, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  /** «martes, 22 de diciembre» / «Tuesday 22 December». */
  const formatLongDate = (date: string) => longDate.format(new Date(`${date}T00:00:00Z`));
  const canEdit = session.canEditReservations;
  const canSeeGuests = session.canSeeGuests;
  const query = useReservationQuery(id);
  const reservation = query.data;
  const hotel = useHotelQuery();
  const today = todayIn(hotel.data?.timezone ?? "Europe/Madrid");
  const fmt = (cents: number) => money(cents, hotel.data?.currency, intl);

  const types = useRoomTypesQuery();
  const rooms = useRoomsQuery();
  const plans = useRatePlansQuery();

  const editable = !!reservation && canEdit && isOpen(reservation.status);
  const cancellable = !!reservation && canEdit && canCancel(reservation.status);

  // ── Datos del huésped ─────────────────────────────────────────────────────────────
  const [guest, setGuest] = useState<GuestValues | null>(null);
  const [guestTried, setGuestTried] = useState(false);
  const update = useUpdateReservation(id);
  const changes = reservation && guest ? guestChanges(reservation, guest) : {};
  const guestParsed = Object.keys(changes).length > 0 ? parseGuest(changes, t) : null;

  // ── Mover ──────────────────────────────────────────────────────────────────────────
  const [move, setMove] = useState<MoveValues | null>(null);
  const [moveTried, setMoveTried] = useState(false);
  const moveMutation = useMoveReservationFromDetail(id);
  const moveDiff = reservation && move ? moveChanges(reservation, move) : {};
  const moveParsed = Object.keys(moveDiff).length > 0 ? parseMove(moveDiff, t) : null;
  const validStay =
    !!move &&
    /^\d{4}-\d{2}-\d{2}$/.test(move.checkIn) &&
    /^\d{4}-\d{2}-\d{2}$/.test(move.checkOut) &&
    move.checkOut > move.checkIn;
  const moveRates = useStayRatesQuery(move?.checkIn ?? "", move?.checkOut ?? "", {
    enabled: validStay,
  });
  const preview = reservation && move ? movePreview(reservation, move, moveRates.data) : null;

  // ── Cancelar ──────────────────────────────────────────────────────────────────────
  const [confirmCancel, setConfirmCancel] = useState(false);
  const cancel = useCancelReservation(id);
  const cancelInfo = reservation ? cancellationInfo(reservation, today) : null;

  const tour = useTour({
    id: "reservation",
    steps: stepsFor(RESERVATION_TOUR, editable),
    userId: session.userId,
    ready: !!reservation && !session.isPending,
  });

  const type = types.data?.find((item) => item.id === reservation?.roomTypeId);
  const room = rooms.data?.find((item) => item.id === reservation?.roomId);
  const plan = plans.data?.find((item) => item.id === reservation?.ratePlanId);

  const policyText = (() => {
    if (!reservation || !cancelInfo) return "";
    const base = describePolicy(reservation.cancellationPolicy, t);
    if (reservation.status === "cancelled") {
      return reservation.cancellationFeeCents
        ? t("detail.cancelledWithFee", { fee: fmt(reservation.cancellationFeeCents) })
        : t("detail.cancelledFree");
    }
    if (!canCancel(reservation.status)) return base;
    if (cancelInfo.free && cancelInfo.deadline)
      return t("detail.stillFree", { policy: base, date: formatLongDate(cancelInfo.deadline) });
    return t("detail.feeNow", { policy: base, fee: fmt(cancelInfo.feeCents) });
  })();

  return {
    canSeeGuests,
    loading: query.isPending,
    notFound: query.isError,
    reservation,
    fmt,
    formatLongDate,
    canEdit,
    editable,
    cancellable,
    statusLabel: reservation ? t(STATUS_KEYS[reservation.status]) : "",
    statusTone: reservation ? STATUS_TONES[reservation.status] : "neutral",
    source: reservation ? sourceLabel(reservation.source, t) : "",
    arrivesIn: reservation ? daysBetween(today, reservation.checkIn) : 0,
    planningHref: reservation ? stayHref(reservation, today) : "/planning",
    typeLabel: type ? `${type.code} · ${type.name}` : "—",
    roomLabel: room ? room.number : t("reservations.unassigned"),
    // El nombre del plan ya dice el régimen («Flexible con desayuno»): no se repite.
    planLabel: plan ? `${plan.code} · ${plan.name}` : "—",
    policyText,
    tour,

    guest: {
      open: guest !== null,
      values: guest,
      errors: guestTried && guestParsed && !guestParsed.ok ? guestParsed.errors : {},
      dirty: guestParsed !== null,
      saving: update.isPending,
      start: () => {
        if (!reservation) return;
        setGuestTried(false);
        setGuest(guestValues(reservation));
      },
      close: () => setGuest(null),
      set: (field: keyof GuestValues, value: string) =>
        setGuest((current) => current && { ...current, [field]: value }),
      save: () => {
        setGuestTried(true);
        if (!guestParsed) {
          setGuest(null); // Nada cambió: cerrar sin petición.
          return true;
        }
        if (!guestParsed.ok) return false;
        update.mutate(guestParsed.data, { onSuccess: () => setGuest(null) });
        return true;
      },
    },

    move: {
      open: move !== null,
      values: move,
      errors: moveTried && moveParsed && !moveParsed.ok ? moveParsed.errors : {},
      dirty: moveParsed !== null,
      /** Con el huésped dentro, la llegada ya pasó: solo se cambia la salida o la habitación. */
      lockCheckIn: reservation?.status === "checked_in",
      saving: moveMutation.isPending,
      preview,
      quoteLoading: moveRates.isFetching,
      typeOptions: sellableTypes(types.data).map((item) => ({
        value: item.id,
        label: t("detail.upTo", { code: item.code, name: item.name, max: item.maxOccupancy }),
      })),
      roomOptions: move
        ? roomsOfType(rooms.data, move.roomTypeId).map((item) => ({
            value: item.id,
            label: item.number,
          }))
        : [],
      start: () => {
        if (!reservation) return;
        setMoveTried(false);
        setMove(moveValues(reservation));
      },
      close: () => setMove(null),
      set: <F extends keyof MoveValues>(field: F, value: MoveValues[F]) =>
        setMove((current) => current && updateMoveValues(current, field, value)),
      save: () => {
        setMoveTried(true);
        if (!moveParsed) {
          setMove(null);
          return true;
        }
        if (!moveParsed.ok) return false;
        moveMutation.mutate(moveParsed.data, { onSuccess: () => setMove(null) });
        return true;
      },
    },

    cancel: {
      open: confirmCancel,
      info: cancelInfo,
      pending: cancel.isPending,
      ask: () => setConfirmCancel(true),
      close: () => setConfirmCancel(false),
      confirm: () => cancel.mutate(undefined, { onSettled: () => setConfirmCancel(false) }),
    },
  };
};

export type ReservationDetailState = ReturnType<typeof useReservationDetail>;
