import type { OnboardingStep } from "@hostaria/shared";
import { useState } from "react";
import { useSession } from "@/features/session/useSession";
import type { TranslationKey } from "@/lib/i18n";
import { useTranslation } from "@/lib/useTranslation";
import { useCompleteOnboarding, useOnboardingQuery } from "./useOnboardingQuery";

/** A dónde lleva cada paso cuando se quiere hacer «a fondo», fuera del asistente. */
const STEP_LINKS: Partial<Record<OnboardingStep, { href: string; label: TranslationKey }>> = {
  account: { href: "/mi-cuenta", label: "welcome.step.account.action" },
  hotel: { href: "/ajustes", label: "welcome.step.hotel.action" },
};

const linkFor = (key: OnboardingStep, t: ReturnType<typeof useTranslation>["t"]) => {
  const link = STEP_LINKS[key];
  return link ? { href: link.href, label: t(link.label) } : null;
};

/**
 * Capa 2 · la Bienvenida. El estado de cada paso lo calcula la API con los datos del hotel:
 * aquí solo se traduce a lo que se pinta. Los tres pasos son imprescindibles.
 */
export const useOnboarding = () => {
  const session = useSession();
  const { t } = useTranslation();
  const query = useOnboardingQuery();
  const complete = useCompleteOnboarding();
  const [reviewing, setReviewing] = useState(false);

  const data = query.data;
  const steps = (data?.steps ?? []).map((step) => ({
    ...step,
    title: t(`welcome.step.${step.key}.title`),
    description: t(`welcome.step.${step.key}.description`),
    link: linkFor(step.key, t),
  }));
  const counts = data?.counts;

  return {
    loading: query.isPending,
    canEdit: session.canEditSettings,
    completed: Boolean(data?.completedAt),
    progress: t("welcome.progress", {
      done: steps.filter((step) => step.done).length,
      total: steps.length,
    }),
    steps,
    /** Cómo está el hotel ahora mismo: lo que hay y lo que falta revisar. */
    status: counts
      ? {
          have: [
            t("welcome.status.types", { count: counts.roomTypes }),
            t("welcome.status.rooms", { count: counts.rooms }),
            t("welcome.status.reservations", { count: counts.reservations }),
            t("welcome.status.guests", { count: counts.guests }),
          ],
          pending: [
            counts.withoutRoom
              ? t("welcome.status.withoutRoom", { count: counts.withoutRoom })
              : null,
            counts.unpricedTypes
              ? t("welcome.status.unpriced", { count: counts.unpricedTypes })
              : null,
          ].filter((line): line is string => line !== null),
        }
      : null,
    canFinish: steps.length > 0 && steps.every((step) => step.done),
    finishing: complete.isPending,
    /**
     * Lo importado se revisa antes de terminar: dónde mirar cada cosa. Terminar pide una
     * confirmación más, porque después ya se trabaja con estos datos.
     */
    checks: [
      { href: "/planning", label: t("welcome.review.planning") },
      { href: "/reservas", label: t("welcome.review.reservations") },
      { href: "/huespedes", label: t("welcome.review.guests") },
      { href: "/ajustes", label: t("welcome.review.rooms") },
    ],
    reviewing,
    finish: () => setReviewing(true),
    cancelFinish: () => setReviewing(false),
    confirmFinish: () => complete.mutate(undefined, { onSuccess: () => setReviewing(false) }),
  };
};

export type OnboardingState = ReturnType<typeof useOnboarding>;
