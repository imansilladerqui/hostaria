/**
 * Analítica de producto con Google Tag Manager (GTM).
 *
 * Por qué GTM y no gtag directo: el código solo empuja eventos a `window.dataLayer`; qué
 * herramienta los recibe (GA4, otra) se decide en el panel de GTM, sin redesplegar.
 *
 * Reglas, que el tipo hace cumplir:
 * 1. Eventos de una lista cerrada (`AnalyticsEvent`): nada de nombres inventados al vuelo.
 * 2. Ningún dato personal: ni nombres, ni emails, ni documentos, ni IDs de reservas.
 *    Los parámetros solo admiten valores de listas cerradas o números.
 * 3. Sin `NEXT_PUBLIC_GTM_ID`, `track` no hace nada: en local y en los tests no se mide.
 */
export const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID ?? "";

type AnalyticsEvent =
  { event: "page_view"; page: string } | { event: "action"; action: AnalyticsAction };

/** Acciones de negocio que medimos: los pasos del día a día del hotel. */
export type AnalyticsAction =
  | "reservation_created"
  | "reservation_updated"
  | "reservation_moved"
  | "reservation_cancelled"
  | "check_in"
  | "check_out"
  | "checkin_link_copied"
  | "booking_settings_saved"
  | "guest_updated"
  | "invoice_issued"
  | "invoice_rectified"
  | "rates_saved"
  | "channel_reconciled"
  | "channel_retried"
  | "proposal_applied"
  | "ai_action_confirmed"
  | "reservations_imported"
  | "import_applied"
  | "signup_completed"
  | "onboarding_rooms_added"
  | "onboarding_completed"
  | "team_joined"
  | "team_invited"
  | "team_changed"
  | "platform_invited"
  | "access_requested"
  | "platform_settings_saved"
  | "platform_translation_saved"
  | "platform_hotel_suspended"
  | "platform_channel_connected"
  | "platform_hotel_reactivated"
  | "platform_support_started"
  | "platform_support_ended"
  | "settings_saved"
  | "catalog_changed"
  | "account_saved"
  | "hotel_switched"
  | "hotel_created"
  | "logged_out";

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
  }
}

export const track = (payload: AnalyticsEvent) => {
  if (!GTM_ID || typeof window === "undefined") return;
  window.dataLayer ??= [];
  window.dataLayer.push(payload);
};

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * `/reservas/1ea5…` → `/reservas/[id]`. Así todas las fichas suman en la misma página del
 * informe y el ID (que identifica a un huésped) no sale del panel.
 */
export const pageForAnalytics = (pathname: string) => pathname.replace(UUID, "[id]");
