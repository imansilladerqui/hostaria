import type { IsoDate } from "@hostaria/shared";
import { useState } from "react";
import { MEAL_KEYS } from "@/features/rates/ratesForms";
import { money } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import {
  capacityProblem,
  emptyReservation,
  type NewReservationField,
  type NewReservationValues,
  nightsOf,
  previewQuote,
  roomsOfType,
  sellablePlans,
  sellableTypes,
  toPayload,
  updateValues,
} from "./newReservation";
import {
  useCreateReservation,
  useRatePlansQuery,
  useRoomsQuery,
  useRoomTypesQuery,
  useStayRatesQuery,
} from "./useNewReservationQuery";

export type NewReservationStart = {
  checkIn: IsoDate;
  checkOut: IsoDate;
  roomTypeId?: string;
  roomId?: string;
};

/**
 * Capa 2 · el formulario: valores, opciones que dependen de otros campos, precio en vivo
 * y envío. La vista no decide nada: pinta lo que esto le da.
 */
export const useNewReservation = ({
  start,
  onCreated,
}: {
  start: NewReservationStart | null;
  onCreated: (id: string) => void;
}) => {
  const open = start !== null;
  const { t, intl } = useTranslation();
  const [values, setValues] = useState<NewReservationValues | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  // Cada vez que se abre, se parte de lo que se pulsó (botón o celda libre).
  const [openedWith, setOpenedWith] = useState<NewReservationStart | null>(null);
  if (start !== openedWith) {
    setOpenedWith(start);
    setShowErrors(false);
    setValues(
      start
        ? {
            ...emptyReservation(start.checkIn, start.checkOut),
            roomTypeId: start.roomTypeId ?? "",
            roomId: start.roomId ?? "",
          }
        : null,
    );
  }

  const types = useRoomTypesQuery({ enabled: open });
  const plans = useRatePlansQuery({ enabled: open });
  const rooms = useRoomsQuery({ enabled: open });
  const current = values ?? emptyReservation("", "");
  const rates = useStayRatesQuery(current.checkIn, current.checkOut, {
    enabled: open && nightsOf(current) > 0,
  });
  const create = useCreateReservation();

  // Con un solo plan o un solo tipo, se elige solo.
  const typeOptions = sellableTypes(types.data);
  const planOptions = sellablePlans(plans.data);
  const withDefaults = (form: NewReservationValues): NewReservationValues => ({
    ...form,
    roomTypeId: form.roomTypeId || (typeOptions.length === 1 ? (typeOptions[0]?.id ?? "") : ""),
    ratePlanId: form.ratePlanId || (planOptions[0]?.id ?? ""),
  });
  const effective = withDefaults(current);

  const parsed = toPayload(effective, t);
  const selectedType = typeOptions.find((type) => type.id === effective.roomTypeId);
  const capacity = capacityProblem(selectedType, effective, t);
  const quote = previewQuote(effective, rates.data);
  const errors = showErrors && !parsed.ok ? parsed.errors : {};

  const blocker =
    capacity ??
    (quote.state === "missing_rates"
      ? t("newRes.noPrice", { count: quote.dates.length, dates: quote.dates.join(", ") })
      : quote.state === "min_stay"
        ? t("newRes.minStay", { count: quote.minStay })
        : null);

  const submit = () => {
    setShowErrors(true);
    if (!parsed.ok || blocker) return false;
    create.mutate(parsed.data, { onSuccess: (saved) => onCreated(saved.id) });
    return true;
  };

  return {
    open,
    values: effective,
    set: <F extends NewReservationField>(field: F, value: NewReservationValues[F]) =>
      setValues((previous) => previous && updateValues(withDefaults(previous), field, value)),
    errors,
    loading: types.isPending || plans.isPending || rooms.isPending,
    typeOptions: typeOptions.map((type) => ({
      value: type.id,
      label: t("newRes.typeOption", { code: type.code, name: type.name, max: type.maxOccupancy }),
    })),
    planOptions: planOptions.map((plan) => ({
      value: plan.id,
      label: `${plan.name} (${t(MEAL_KEYS[plan.mealPlan])})`,
    })),
    roomOptions: roomsOfType(rooms.data, effective.roomTypeId).map((room) => ({
      value: room.id,
      label: `${room.number}${room.floor === null ? "" : t("newRes.floorSuffix", { floor: room.floor })}`,
    })),
    nights: nightsOf(effective),
    quote:
      quote.state === "ok"
        ? {
            total: money(quote.totalCents, "EUR", intl),
            perNight: money(Math.round(quote.totalCents / quote.nights), "EUR", intl),
            nightly: quote.nightly.map((night) => ({
              date: night.date,
              amount: money(night.amountCents, "EUR", intl),
            })),
          }
        : null,
    quoteLoading: rates.isFetching && quote.state !== "ok",
    blocker,
    submitting: create.isPending,
    submit,
  };
};

export type NewReservationState = ReturnType<typeof useNewReservation>;
