import type { TranslationKey } from "@/lib/i18n";

/**
 * Un paso del tour: qué zona se ilumina (`target` = el valor de `data-tour` en la pantalla)
 * y qué se explica. Sin `target`, el paso va centrado (bienvenida).
 */
export type TourStep = {
  target?: string;
  /** Claves de lib/i18n.ts: el tour se pinta en el idioma de cada persona. */
  title: TranslationKey;
  description: TranslationKey;
  /** Solo para quien puede crear y mover reservas (no se enseña a Limpieza). */
  editorsOnly?: boolean;
};

export const OVERVIEW_TOUR: TourStep[] = [
  {
    title: "tour.overview.0.title",
    description: "tour.overview.0.description",
  },
  {
    target: "today",
    title: "tour.overview.1.title",
    description: "tour.overview.1.description",
  },
  {
    target: "ahead",
    title: "tour.overview.2.title",
    description: "tour.overview.2.description",
  },
  {
    target: "rates",
    title: "tour.overview.3.title",
    description: "tour.overview.3.description",
  },
  {
    target: "hotel",
    title: "tour.overview.4.title",
    description: "tour.overview.4.description",
  },
];

export const PLANNING_TOUR: TourStep[] = [
  {
    title: "tour.planning.0.title",
    description: "tour.planning.0.description",
  },
  {
    target: "days",
    title: "tour.planning.1.title",
    description: "tour.planning.1.description",
  },
  {
    target: "building",
    title: "tour.planning.2.title",
    description: "tour.planning.2.description",
  },
  {
    target: "states",
    title: "tour.planning.3.title",
    description: "tour.planning.3.description",
  },
  {
    target: "filters",
    title: "tour.planning.4.title",
    description: "tour.planning.4.description",
  },
  {
    target: "queue",
    title: "tour.planning.5.title",
    description: "tour.planning.5.description",
  },
  {
    target: "newReservation",
    editorsOnly: true,
    title: "tour.planning.6.title",
    description: "tour.planning.6.description",
  },
];

/** Para quien solo puede mirar (recepción, limpieza) se quitan los pasos de edición. */
export const stepsFor = (steps: TourStep[], canEdit: boolean) =>
  canEdit ? steps : steps.filter((step) => !step.editorsOnly);

export const RATES_TOUR: TourStep[] = [
  {
    title: "tour.rates.0.title",
    description: "tour.rates.0.description",
  },
  {
    target: "calendar",
    title: "tour.rates.1.title",
    description: "tour.rates.1.description",
  },
  {
    target: "plan-picker",
    title: "tour.rates.2.title",
    description: "tour.rates.2.description",
  },
  {
    target: "price-panel",
    title: "tour.rates.3.title",
    description: "tour.rates.3.description",
    editorsOnly: true,
  },
  {
    target: "bulk",
    title: "tour.rates.4.title",
    description: "tour.rates.4.description",
    editorsOnly: true,
  },
  {
    target: "plans",
    title: "tour.rates.5.title",
    description: "tour.rates.5.description",
  },
  {
    target: "policies",
    title: "tour.rates.6.title",
    description: "tour.rates.6.description",
  },
];

export const RESERVATIONS_TOUR: TourStep[] = [
  {
    title: "tour.reservations.0.title",
    description: "tour.reservations.0.description",
  },
  {
    target: "reservations-modes",
    title: "tour.reservations.1.title",
    description: "tour.reservations.1.description",
  },
  {
    target: "reservations-search",
    title: "tour.reservations.2.title",
    description: "tour.reservations.2.description",
  },
  {
    target: "reservations-lanes",
    title: "tour.reservations.3.title",
    description: "tour.reservations.3.description",
  },
];

export const RESERVATION_TOUR: TourStep[] = [
  {
    title: "tour.reservation.0.title",
    description: "tour.reservation.0.description",
  },
  {
    target: "reservation-actions",
    title: "tour.reservation.1.title",
    description: "tour.reservation.1.description",
    editorsOnly: true,
  },
  {
    target: "reservation-nights",
    title: "tour.reservation.2.title",
    description: "tour.reservation.2.description",
  },
  {
    target: "reservation-policy",
    title: "tour.reservation.3.title",
    description: "tour.reservation.3.description",
  },
  {
    target: "reservation-guest",
    title: "tour.reservation.4.title",
    description: "tour.reservation.4.description",
  },
];
