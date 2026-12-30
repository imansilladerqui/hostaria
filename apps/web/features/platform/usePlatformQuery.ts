import {
  type AccessRequest,
  accessRequestSchema,
  invitationLinkSchema,
  type JobTitle,
  type PlatformEvent,
  type PlatformHotel,
  type PlatformInvitation,
  type PlatformInviteInput,
  type PlatformSettings,
  platformEventSchema,
  platformHotelSchema,
  platformInvitationSchema,
  platformSettingsSchema,
  type SuspendHotelInput,
} from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import type { SentInvitation } from "@/features/team/useTeamQuery";
import { api } from "@/lib/api";
import { defineQuery, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 1 · la consola de la plataforma. Solo el equipo de hostar.ia: a los demás, 404. */
const invitationsQuery = defineQuery({
  key: () => ["platform", "invitations"],
  fetch: (): Promise<PlatformInvitation[]> =>
    api("/platform/invitations", { schema: z.array(platformInvitationSchema) }),
});
const hotelsQuery = defineQuery({
  key: () => ["platform", "hotels"],
  fetch: (): Promise<PlatformHotel[]> =>
    api("/platform/hotels", { schema: z.array(platformHotelSchema) }),
});
const settingsQuery = defineQuery({
  key: () => ["platform", "settings"],
  fetch: (): Promise<PlatformSettings> =>
    api("/platform/settings", { schema: platformSettingsSchema }),
});

const requestsQuery = defineQuery({
  key: () => ["platform", "access-requests"],
  fetch: (): Promise<AccessRequest[]> =>
    api("/platform/access-requests", { schema: z.array(accessRequestSchema) }),
});

const eventsQuery = defineQuery({
  key: () => ["platform", "events"],
  fetch: (): Promise<PlatformEvent[]> =>
    api("/platform/events", { schema: z.array(platformEventSchema) }),
});
export const usePlatformEventsQuery = (options: { enabled: boolean }) =>
  useApiQuery(eventsQuery, undefined, options);

export const usePlatformRequestsQuery = (options: { enabled: boolean }) =>
  useApiQuery(requestsQuery, undefined, options);

export const usePlatformInvitationsQuery = (options: { enabled: boolean }) =>
  useApiQuery(invitationsQuery, undefined, options);
export const usePlatformHotelsQuery = (options: { enabled: boolean }) =>
  useApiQuery(hotelsQuery, undefined, options);
export const usePlatformSettingsQuery = (options: { enabled: boolean }) =>
  useApiQuery(settingsQuery, undefined, options);

/** Toda acción de la consola deja una línea en el registro: se refresca con lo que cambió. */
const useRefresh = () => {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["platform", "invitations"] }),
      client.invalidateQueries({ queryKey: ["platform", "events"] }),
    ]);
};

export const useSuspendHotel = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    meta: {
      action: "platform_hotel_suspended",
      success: (data) => t("platform.hotels.suspended", { hotel: (data as { name: string }).name }),
    },
    mutationFn: async ({ id, name, ...body }: SuspendHotelInput & { id: string; name: string }) => {
      await api(`/platform/hotels/${id}/suspend`, { method: "POST", body });
      return { name };
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["platform"] }),
  });
};

export const useReactivateHotel = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    meta: {
      action: "platform_hotel_reactivated",
      success: (data) =>
        t("platform.hotels.reactivated", { hotel: (data as { name: string }).name }),
    },
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      await api(`/platform/hotels/${id}/reactivate`, { method: "POST" });
      return { name };
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["platform"] }),
  });
};

export const useInviteHotel = () => {
  const { t } = useTranslation();
  const refresh = useRefresh();
  return useMutation({
    meta: {
      action: "platform_invited",
      success: (data) => t("platform.invite.sent", { email: (data as SentInvitation).email }),
    },
    mutationFn: async (input: PlatformInviteInput): Promise<SentInvitation> => ({
      ...(await api("/platform/invitations", {
        method: "POST",
        body: input,
        schema: invitationLinkSchema,
      })),
      email: input.email,
    }),
    onSuccess: refresh,
  });
};

export const useResendHotelInvitation = () => {
  const { t } = useTranslation();
  const refresh = useRefresh();
  return useMutation({
    meta: {
      action: "platform_invited",
      success: (data) => t("platform.invite.sent", { email: (data as SentInvitation).email }),
    },
    mutationFn: async ({ id, email }: { id: string; email: string }): Promise<SentInvitation> => ({
      ...(await api(`/platform/invitations/${id}/resend`, {
        method: "POST",
        schema: invitationLinkSchema,
      })),
      email,
    }),
    onSuccess: refresh,
  });
};

export const useRevokeHotelInvitation = () => {
  const { t } = useTranslation();
  const refresh = useRefresh();
  return useMutation({
    meta: { action: "platform_invited", success: () => t("platform.invitations.revoked") },
    mutationFn: (id: string) => api(`/platform/invitations/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
};

export const useSavePlatformSettings = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    meta: { action: "platform_settings_saved", success: () => t("platform.settings.saved") },
    mutationFn: (input: PlatformSettings) =>
      api("/platform/settings", { method: "PUT", body: input, schema: platformSettingsSchema }),
    onSuccess: (settings) => {
      client.setQueryData(["platform", "settings"], settings);
      client.invalidateQueries({ queryKey: ["platform", "events"] });
      // El aviso sale en /auth/me: el propio panel del admin lo enseña al momento.
      return client.invalidateQueries({ queryKey: ["me"] });
    },
  });
};

/** Invitar desde una solicitud: cambia la solicitud y suma una invitación. Se refrescan las dos. */
export const useInviteFromRequest = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    meta: {
      action: "platform_invited",
      success: (data) => t("platform.invite.sent", { email: (data as SentInvitation).email }),
    },
    mutationFn: async (input: {
      id: string;
      email: string;
      jobTitle: JobTitle;
    }): Promise<SentInvitation> => ({
      ...(await api(`/platform/access-requests/${input.id}/invite`, {
        method: "POST",
        body: { jobTitle: input.jobTitle },
        schema: invitationLinkSchema,
      })),
      email: input.email,
    }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["platform"] }),
  });
};

export const useDismissRequest = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    meta: { action: "platform_invited", success: () => t("platform.requests.dismissed") },
    mutationFn: ({ id, ...body }: { id: string; reason: string; notify: boolean }) =>
      api(`/platform/access-requests/${id}/dismiss`, { method: "POST", body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["platform"] }),
  });
};

export const useConnectChannel = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  return useMutation({
    meta: {
      action: "platform_channel_connected",
      success: (data) => t("platform.hotels.connected", { hotel: (data as { name: string }).name }),
    },
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      await api(`/platform/hotels/${id}/channel`, { method: "POST" });
      return { name };
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["platform"] }),
  });
};
