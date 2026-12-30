"use client";

import type { Reservation } from "@hostaria/shared";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Loading } from "@/components/ui/loading";
import { Empty, PageHeader, Section } from "@/components/ui/panel";
import { SectionProposals } from "@/features/ai/components/proposalCards";
import { useTranslation } from "@/lib/useTranslation";
import { useArrivals } from "../useArrivals";
import { StayActions } from "./stayActions";

/** Capa 3 · Llegadas. Solo pinta: lo que decide vive en useArrivals. */
export const ArrivalsView = () => {
  const state = useArrivals();
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t("title.arrivals")} subtitle={t("arrivals.subtitle")} />
      <SectionProposals only={["assign"]} />
      {state.loading ? (
        <Loading label={t("arrivals.loading")} />
      ) : (
        <>
          <Section title={t("arrivals.arrivals", { count: state.arrivals.length })}>
            <StayList items={state.arrivals} empty={t("arrivals.noArrivals")} />
          </Section>
          <Section title={t("arrivals.departures", { count: state.departures.length })}>
            <StayList items={state.departures} empty={t("arrivals.noDepartures")} />
          </Section>
        </>
      )}
    </>
  );
};

const StayList = ({ items, empty }: { items: Reservation[]; empty: string }) => {
  const { t } = useTranslation();
  if (items.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {items.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5">
          <Link href={`/reservas/${r.id}`} className="font-semibold hover:underline">
            {r.guestName}
          </Link>
          <span className="text-[13px] text-muted">
            {r.code} · {t("arrivals.people", { count: r.adults + r.children })}
          </span>
          <Badge tone={r.status === "confirmed" ? "pending" : "neutral"}>
            {t(`status.${r.status}`)}
          </Badge>
          <span className="ml-auto flex items-center gap-2">
            <StayActions reservation={r} />
          </span>
        </li>
      ))}
    </ul>
  );
};
