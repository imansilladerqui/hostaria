import { addDays, type IsoDate, todayIn } from "@hostaria/shared";
import { useState } from "react";
import { useHotelQuery, usePlanningQuery } from "@/features/planning/usePlanningQuery";
import { useDailyRatesQuery } from "@/features/rates/useRatesQuery";
import { useRatePlansQuery } from "@/features/reservations/useNewReservationQuery";
import { useSession } from "@/features/session/useSession";
import { wholeMoney } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import {
  type Assignment,
  type PriceChange,
  priceBatches,
  proposalFingerprint,
  proposeAssignments,
  proposeDemandPrices,
  proposePriceGaps,
  undoBatches,
} from "./proposals";
import { useDiscardedProposals } from "./useDiscardedProposals";
import { useApplyPrices, useApplyRooms } from "./useProposalsQuery";

export type ProposalId = "assign" | "gaps" | "demand";
type Snapshot =
  | { kind: "rooms"; items: Assignment[] }
  | { kind: "prices"; items: PriceChange[]; undoable: boolean };

const SHOWN_CHANGES = 8;
const utc = (date: IsoDate) => new Date(`${date}T00:00:00Z`);

/**
 * Capa 2 · las propuestas de hostar.ia: las detectan reglas sobre los datos del hotel (gratis,
 * sin llamar a la IA) y cada sección enseña las suyas (`only`). Aplicar y deshacer, ahí mismo.
 * Sin IA conectada no se calcula nada: las tarjetas no aparecen.
 */
export const useProposals = (only: readonly ProposalId[]) => {
  const session = useSession();
  const { t, intl } = useTranslation();
  const shortDate = new Intl.DateTimeFormat(intl, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const hotel = useHotelQuery();
  const today = todayIn(hotel.data?.timezone ?? "Europe/Madrid");
  const ready = hotel.isSuccess;
  // 62 días: lo máximo que da el planning; así se ven estancias largas que empiezan esta semana.
  const planning = usePlanningQuery(addDays(today, -1), addDays(today, 60), { enabled: ready });
  // Cuatro semanas hacia atrás: de ahí salen los precios de referencia.
  const rates = useDailyRatesQuery(addDays(today, -28), addDays(today, 29), { enabled: ready });
  const plans = useRatePlansQuery();
  const applyRooms = useApplyRooms();
  const applyPrices = useApplyPrices();

  const [applied, setApplied] = useState<Partial<Record<ProposalId, Snapshot>>>({});
  const discarded = useDiscardedProposals(hotel.data?.id);
  const [open, setOpen] = useState<ProposalId[]>([]);

  const fmt = (cents: number) => wholeMoney(cents, hotel.data?.currency, intl);
  const typeCode = new Map((planning.data?.roomTypes ?? []).map((type) => [type.id, type.code]));
  const planCode = new Map((plans.data ?? []).map((plan) => [plan.id, plan.code]));
  const catalog = {
    plans: plans.data ?? [],
    types: (planning.data?.roomTypes ?? []).map((type) => ({ ...type, active: true })),
  };

  // ── Lo que hay que proponer ahora (o lo que se aplicó, congelado) ───────────────────
  const fresh = {
    assign: planning.data ? proposeAssignments(planning.data, today) : [],
    gaps: rates.data ? proposePriceGaps(rates.data, catalog, today) : [],
    demand:
      planning.data && rates.data
        ? proposeDemandPrices(planning.data, rates.data, catalog, today)
        : [],
  };
  const assignItems = applied.assign?.kind === "rooms" ? applied.assign.items : fresh.assign;
  const gapItems = applied.gaps?.kind === "prices" ? applied.gaps.items : fresh.gaps;
  const demandItems = applied.demand?.kind === "prices" ? applied.demand.items : fresh.demand;
  const fingerprints: Record<ProposalId, string> = {
    assign: proposalFingerprint(fresh.assign),
    gaps: proposalFingerprint(fresh.gaps),
    demand: proposalFingerprint(fresh.demand),
  };

  const priceLines = (items: PriceChange[], reason: (change: PriceChange) => string) =>
    priceBatches(items).flatMap((batch) =>
      batch.runs.map((run) => ({
        what: `${typeCode.get(batch.roomTypeId) ?? "?"} · ${planCode.get(batch.ratePlanId) ?? "?"}`,
        from:
          run.from === run.to
            ? shortDate.format(utc(run.from))
            : `${shortDate.format(utc(run.from))} → ${shortDate.format(utc(run.to))}`,
        to: `${fmt(batch.amountCents)}${reason(items.find((item) => item.date === run.from && item.roomTypeId === batch.roomTypeId && item.ratePlanId === batch.ratePlanId) as PriceChange)}`,
      })),
    );

  const base = [
    {
      id: "assign" as const,
      question: t("ai.assign.question"),
      allowed: session.canEditReservations,
      count: assignItems.length,
      area: t("ai.assign.area"),
      title: t("ai.assign.title", { count: assignItems.length }),
      why: t("ai.assign.why"),
      changes: assignItems.map((item) => ({
        what: item.code,
        from: t("ai.arrives", {
          guest: item.guestName,
          type: item.typeCode,
          date: shortDate.format(utc(item.checkIn)),
        }),
        to: t("ai.room", { number: item.roomNumber }),
      })),
      applyLabel: t("ai.assign.apply", { count: assignItems.length }),
      href: "/planning",
      hrefLabel: t("detail.seeInPlanning"),
      undoable: true,
    },
    {
      id: "demand" as const,
      question: t("ai.demand.question"),
      allowed: session.canEditSettings,
      count: demandItems.length,
      area: t("ai.demand.area"),
      title: t("ai.demand.title", { count: demandItems.length }),
      why: t("ai.demand.why"),
      changes: priceLines(demandItems, (change) =>
        change?.fromCents ? t("ai.before", { price: fmt(change.fromCents) }) : "",
      ),
      applyLabel: t("ai.demand.apply"),
      href: "/tarifas",
      hrefLabel: t("ai.seeInRates"),
      undoable: true,
    },
    {
      id: "gaps" as const,
      question: t("ai.gaps.question"),
      allowed: session.canEditSettings,
      count: gapItems.length,
      area: t("ai.gaps.area"),
      title: t("ai.gaps.title", { count: gapItems.length }),
      why: t("ai.gaps.why"),
      changes: priceLines(gapItems, () => t("ai.likeLastWeek")),
      applyLabel: t("ai.gaps.apply"),
      href: "/tarifas",
      hrefLabel: t("ai.seeInRates"),
      undoable: false,
    },
  ];

  const apply = (id: ProposalId) => {
    if (id === "assign") {
      const items = fresh.assign;
      const message = t("ai.msg.assigned", {
        count: items.length,
        list: items.map((item) => `${item.code} → ${item.roomNumber}`).join(", "),
      });
      applyRooms.mutate(
        {
          changes: items.map((item) => ({
            reservationId: item.reservationId,
            roomId: item.roomId,
          })),
          message,
        },
        {
          onSuccess: () => {
            setApplied((current) => ({ ...current, assign: { kind: "rooms", items } }));
          },
        },
      );
      return;
    }
    const items = id === "gaps" ? fresh.gaps : fresh.demand;
    const message =
      id === "gaps"
        ? t("ai.msg.gaps", { count: items.length })
        : t("ai.msg.demand", { count: items.length });
    applyPrices.mutate(
      { batches: priceBatches(items), message },
      {
        onSuccess: () => {
          setApplied((current) => ({
            ...current,
            [id]: { kind: "prices", items, undoable: id === "demand" },
          }));
        },
      },
    );
  };

  const undo = (id: ProposalId) => {
    const snapshot = applied[id];
    if (!snapshot) return;
    const forget = () =>
      setApplied((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    if (snapshot.kind === "rooms") {
      const message = t("ai.msg.undoAssign", { count: snapshot.items.length });
      applyRooms.mutate(
        {
          changes: snapshot.items.map((item) => ({
            reservationId: item.reservationId,
            roomId: null,
          })),
          message,
        },
        {
          onSuccess: () => {
            forget();
          },
        },
      );
      return;
    }
    const message = t("ai.msg.undoPrices", { count: snapshot.items.length });
    applyPrices.mutate(
      { batches: undoBatches(snapshot.items), message },
      {
        onSuccess: () => {
          forget();
        },
      },
    );
  };

  const busy = applyRooms.isPending || applyPrices.isPending;
  const proposals = base
    .filter((proposal) => only.includes(proposal.id))
    .filter(
      (proposal) =>
        proposal.allowed &&
        (applied[proposal.id] || !discarded.isDiscarded(proposal.id, fingerprints[proposal.id])),
    )
    .filter((proposal) => proposal.count > 0 || applied[proposal.id])
    .map((proposal) => {
      const done = Boolean(applied[proposal.id]);
      const expanded = open.includes(proposal.id) && !done;
      return {
        ...proposal,
        done,
        expanded,
        shownChanges: proposal.changes.slice(0, SHOWN_CHANGES),
        moreChanges: Math.max(0, proposal.changes.length - SHOWN_CHANGES),
        canUndo: done && proposal.undoable,
        busy,
        apply: () => apply(proposal.id),
        undo: () => undo(proposal.id),
        discard: () => discarded.discard(proposal.id, fingerprints[proposal.id]),
        toggle: () =>
          setOpen((current) =>
            current.includes(proposal.id)
              ? current.filter((item) => item !== proposal.id)
              : [...current, proposal.id],
          ),
      };
    });
  const pending = proposals.filter((proposal) => !proposal.done).length;

  return {
    loading: !ready || planning.isPending || rates.isPending || plans.isPending,
    isError: planning.isError || rates.isError,
    retry: () => Promise.all([planning.refetch(), rates.refetch()]),
    proposals,
    pending,
  };
};

export type ProposalsState = ReturnType<typeof useProposals>;
