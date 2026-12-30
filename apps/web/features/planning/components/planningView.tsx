"use client";

import { Button } from "@/components/ui/button";
import { SectionProposals } from "@/features/ai/components/proposalCards";
import { NewReservationDialog } from "@/features/reservations/components/newReservationDialog";
import { useTranslation } from "@/lib/useTranslation";
import { usePlanningPage } from "../usePlanningPage";
import { BuildingView } from "./buildingView";

/** Capa 3 · la página del Planning: título, «Nueva reserva» y el edificio. */
export const PlanningView = () => {
  const page = usePlanningPage();
  const { t } = useTranslation();

  return (
    <>
      <header className="flex flex-wrap items-center gap-4">
        <div className="mr-auto flex flex-col gap-1">
          <h1 className="font-display text-[28px] font-semibold tracking-tight">
            {t("title.planning")}
          </h1>
          <p className="text-muted">{t("planning.subtitle")}</p>
        </div>
        {page.canEdit && (
          <Button data-tour="newReservation" variant="primary" onClick={page.openNewReservation}>
            {t("common.newReservation")}
          </Button>
        )}
      </header>

      <SectionProposals only={["assign"]} />

      <BuildingView onNewReservation={page.openNewReservationWith} />

      <NewReservationDialog form={page.newReservation} onClose={page.closeNewReservation} />
    </>
  );
};
