import {
  addDays,
  type CancellationPolicy,
  type IsoDate,
  type RatePlan,
  todayIn,
} from "@hostaria/shared";
import { useState } from "react";
import { useCatalogEditor } from "@/features/catalog/useCatalogEditor";
import { useHotelQuery, usePlanningQuery } from "@/features/planning/usePlanningQuery";
import { useSession } from "@/features/session/useSession";
import { roomTypesCrud } from "@/features/settings/useSettingsQuery";
import { RATES_TOUR, stepsFor } from "@/features/tour/tourSteps";
import { useTour } from "@/features/tour/useTour";
import { useCatalogCreate, useCatalogList, useCatalogRemove, useCatalogUpdate } from "@/lib/crud";
import { centsToEuros, eurosToCents, money, wholeMoney } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import {
  type BulkValues,
  buildCalendar,
  bulkNightCount,
  bulkValues,
  CALENDAR_DAYS,
  describePolicy,
  MEAL_KEYS,
  nightRuns,
  type PriceCell,
  parseBulk,
  parsePlan,
  parsePolicy,
  planValues,
  policyValues,
} from "./ratesForms";
import {
  plansCrud,
  policiesCrud,
  useBulkRates,
  useDailyRatesQuery,
  useNightPrices,
} from "./useRatesQuery";

const utc = (date: IsoDate) => new Date(`${date}T00:00:00Z`);

const toggled = <T>(list: T[], value: T) =>
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

/** Capa 2 · pantalla de Tarifas: políticas, planes y calendario de precios. */
export const useRates = () => {
  const session = useSession();
  const { t, intl } = useTranslation();
  const shortDate = new Intl.DateTimeFormat(intl, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const canEdit = session.canEditSettings;
  const hotel = useHotelQuery();
  const today = todayIn(hotel.data?.timezone ?? "Europe/Madrid");
  const currency = hotel.data?.currency ?? "EUR";

  const policies = useCatalogList(policiesCrud);
  const plans = useCatalogList(plansCrud);
  const types = useCatalogList(roomTypesCrud);

  const policyList = policies.data ?? [];
  const planList = plans.data ?? [];
  const policyById = new Map(policyList.map((policy) => [policy.id, policy]));
  const typeList = [...(types.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const activeTypeIds = typeList.filter((type) => type.active).map((type) => type.id);

  // ── Calendario ───────────────────────────────────────────────────────────────────
  const [chosenPlanId, setPlanId] = useState<string | null>(null);
  const planId = chosenPlanId ?? planList.find((plan) => plan.active)?.id ?? planList[0]?.id ?? "";
  const [chosenFrom, setFrom] = useState<IsoDate | null>(null);
  const from = chosenFrom ?? today;
  const to = addDays(from, CALENDAR_DAYS - 1);
  const rates = useDailyRatesQuery(from, to);
  // La ocupación de cada noche, para poner precio viendo lo llena que está.
  const planning = usePlanningQuery(from, to);
  const rows = buildCalendar(typeList, rates.data ?? [], planId, from, planning.data);

  // ── Precio de noches sueltas ──────────────────────────────────────────────────────
  const [picked, setPicked] = useState<{ roomTypeId: string; dates: IsoDate[] } | null>(null);
  const [amount, setAmount] = useState("");
  const nightPrices = useNightPrices();
  const pickedRow = picked ? rows.find((row) => row.roomType.id === picked.roomTypeId) : undefined;
  const pickedCells = pickedRow?.cells.filter((cell) => picked?.dates.includes(cell.date)) ?? [];
  const amountCents = eurosToCents(amount);
  const clearPicked = () => {
    setPicked(null);
    setAmount("");
  };

  // ── Cambio masivo ─────────────────────────────────────────────────────────────────
  const [bulk, setBulk] = useState<BulkValues | null>(null);
  const [bulkTried, setBulkTried] = useState(false);
  const bulkMutation = useBulkRates();
  const parsedBulk = bulk ? parseBulk(bulk, planId, t) : null;

  const openBulk = (values: BulkValues) => {
    setBulkTried(false);
    setBulk(values);
  };

  const policyEditor = useCatalogEditor({
    create: useCatalogCreate(policiesCrud),
    update: useCatalogUpdate(policiesCrud),
    remove: useCatalogRemove(policiesCrud),
    toValues: (policy: CancellationPolicy | null) => policyValues(policy),
    parse: (values) => parsePolicy(values, t),
  });

  const planEditor = useCatalogEditor({
    create: useCatalogCreate(plansCrud),
    update: useCatalogUpdate(plansCrud),
    remove: useCatalogRemove(plansCrud),
    toValues: (plan: RatePlan | null) => planValues(plan, policyList[0]?.id),
    parse: (values) => parsePlan(values, t),
  });

  const selectedPlan = planList.find((plan) => plan.id === planId);
  const loading = hotel.isPending || policies.isPending || plans.isPending || types.isPending;
  const tour = useTour({
    id: "rates",
    steps: stepsFor(RATES_TOUR, canEdit),
    userId: session.userId,
    ready: !loading && !session.isPending,
  });

  return {
    canEdit,
    loading,
    tour,
    money: (cents: number) => money(cents, currency, intl),
    wholeMoney: (cents: number) => wholeMoney(cents, currency, intl),

    policies: policyList.map((policy) => ({
      ...policy,
      summary: describePolicy(policy, t),
      plans: planList.filter((plan) => plan.cancellationPolicyId === policy.id).length,
    })),
    policyEditor,

    plans: planList.map((plan) => ({
      ...plan,
      meal: t(MEAL_KEYS[plan.mealPlan]),
      policyName: policyById.get(plan.cancellationPolicyId)?.name ?? "—",
    })),
    planEditor,
    policyOptions: policyList.map((policy) => ({
      value: policy.id,
      label: `${policy.name} · ${describePolicy(policy, t)}`,
    })),

    picker: {
      active: pickedCells.length > 0,
      typeLabel: pickedRow ? `${pickedRow.roomType.code} · ${pickedRow.roomType.name}` : "",
      nights: pickedCells.length,
      datesLabel: pickedCells.map((cell) => shortDate.format(utc(cell.date))).join(", "),
      isPicked: (roomTypeId: string, date: IsoDate) =>
        picked?.roomTypeId === roomTypeId && picked.dates.includes(date),
      /** Pulsar una noche la añade o la quita; pulsar otro tipo empieza de nuevo. */
      toggle: (roomTypeId: string, cell: PriceCell) => {
        const same = picked?.roomTypeId === roomTypeId;
        const dates = same
          ? picked.dates.includes(cell.date)
            ? picked.dates.filter((date) => date !== cell.date)
            : [...picked.dates, cell.date]
          : [cell.date];
        if (dates.length === 0) return clearPicked();
        setPicked({ roomTypeId, dates });
        if (!same || amount === "")
          setAmount(cell.amountCents ? centsToEuros(cell.amountCents, intl) : "");
      },
      amount,
      setAmount,
      amountError:
        amount !== "" && (amountCents === null || amountCents < 100 || amountCents > 1_000_000)
          ? t("rates.form.amount")
          : null,
      nudge: (euros: number) =>
        setAmount(String(Math.max(1, Math.round((amountCents ?? 0) / 100) + euros))),
      clear: clearPicked,
      saving: nightPrices.isPending,
      save: () => {
        if (!picked || amountCents === null || amountCents < 100 || amountCents > 1_000_000) return;
        nightPrices.mutate(
          {
            ratePlanId: planId,
            roomTypeId: picked.roomTypeId,
            runs: nightRuns(pickedCells),
            amountCents,
          },
          { onSuccess: clearPicked },
        );
      },
    },

    calendar: {
      planId,
      planLabel: selectedPlan ? `${selectedPlan.code} · ${selectedPlan.name}` : "",
      setPlanId: (id: string) => {
        clearPicked();
        setPlanId(id);
      },
      planOptions: planList.map((plan) => ({
        value: plan.id,
        label: `${plan.code} · ${plan.name}${plan.active ? "" : t("rates.inactiveSuffix")}`,
      })),
      from,
      to,
      today,
      previous: () => {
        clearPicked();
        setFrom(addDays(from, -CALENDAR_DAYS));
      },
      next: () => {
        clearPicked();
        setFrom(addDays(from, CALENDAR_DAYS));
      },
      goToday: () => {
        clearPicked();
        setFrom(null);
      },
      setFrom: (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && setFrom(date),
      dates: rows[0]?.cells.map((cell) => cell.date) ?? [],
      rows,
      missing: rows.reduce((sum, row) => sum + row.missing, 0),
      loading: rates.isPending,
      refreshing: rates.isFetching && !rates.isPending,
    },

    bulk: {
      open: bulk !== null,
      values: bulk,
      errors: bulkTried && parsedBulk && !parsedBulk.ok ? parsedBulk.errors : {},
      nights: bulk ? bulkNightCount(bulk) : 0,
      saving: bulkMutation.isPending,
      typeOptions: typeList
        .filter((type) => type.active)
        .map((type) => ({ value: type.id, label: `${type.code} · ${type.name}` })),
      /** Desde el botón: la quincena que se ve, todos los tipos. */
      openRange: () => openBulk(bulkValues(from, to, activeTypeIds)),
      /** Desde una celda: esa noche y ese tipo, con su precio actual para retocarlo. */
      openCell: (roomTypeId: string, cell: PriceCell) =>
        openBulk(bulkValues(cell.date, cell.date, [roomTypeId], cell.amountCents, cell.minStay)),
      close: () => setBulk(null),
      set: <F extends keyof BulkValues>(field: F, value: BulkValues[F]) =>
        setBulk((current) => current && { ...current, [field]: value }),
      toggleWeekday: (day: number) =>
        setBulk((current) => current && { ...current, weekdays: toggled(current.weekdays, day) }),
      toggleType: (id: string) =>
        setBulk(
          (current) => current && { ...current, roomTypeIds: toggled(current.roomTypeIds, id) },
        ),
      submit: () => {
        setBulkTried(true);
        if (!parsedBulk?.ok) return false;
        bulkMutation.mutate(parsedBulk.data, { onSuccess: () => setBulk(null) });
        return true;
      },
    },
  };
};

export type RatesState = ReturnType<typeof useRates>;
