import {
  type InvitationLink,
  invitationLinkSchema,
  type Role,
  type Team,
  type TeamInviteInput,
  teamSchema,
} from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { defineQuery, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/** Capa 1 · el equipo del hotel (Ajustes → Equipo). Solo dirección: la API lo comprueba. */
const teamQuery = defineQuery({
  key: () => ["team"],
  fetch: (): Promise<Team> => api("/team", { schema: teamSchema }),
});

export const useTeamQuery = (options: { enabled: boolean }) =>
  useApiQuery(teamQuery, undefined, options);

const useRefresh = () => {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ["team"] });
};

/** El enlace recién creado, con a quién va: el aviso y la caja de «copiar» lo nombran. */
export type SentInvitation = InvitationLink & { email: string };

const sentMessage = (t: ReturnType<typeof useTranslation>["t"]) => (data: unknown) =>
  t("team.invite.sent", { email: (data as SentInvitation).email });

export const useInviteMember = () => {
  const { t } = useTranslation();
  const refresh = useRefresh();
  return useMutation({
    meta: { action: "team_invited", success: sentMessage(t) },
    mutationFn: async (input: TeamInviteInput): Promise<SentInvitation> => ({
      ...(await api("/team/invitations", {
        method: "POST",
        body: input,
        schema: invitationLinkSchema,
      })),
      email: input.email,
    }),
    onSuccess: refresh,
  });
};

export const useResendInvitation = () => {
  const { t } = useTranslation();
  const refresh = useRefresh();
  return useMutation({
    meta: { action: "team_invited", success: sentMessage(t) },
    mutationFn: async ({ id, email }: { id: string; email: string }): Promise<SentInvitation> => ({
      ...(await api(`/team/invitations/${id}/resend`, {
        method: "POST",
        schema: invitationLinkSchema,
      })),
      email,
    }),
    onSuccess: refresh,
  });
};

export const useRevokeInvitation = () => {
  const { t } = useTranslation();
  const refresh = useRefresh();
  return useMutation({
    meta: { action: "team_changed", success: () => t("team.revoked") },
    mutationFn: (id: string) => api(`/team/invitations/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
};

export const useChangeRole = () => {
  const { t } = useTranslation();
  const refresh = useRefresh();
  return useMutation({
    meta: { action: "team_changed", success: () => t("team.roleChanged") },
    mutationFn: ({ userId, role }: { userId: string; role: Role }) =>
      api(`/team/members/${userId}`, { method: "PATCH", body: { role } }),
    onSuccess: refresh,
  });
};

export const useRemoveMember = () => {
  const { t } = useTranslation();
  const refresh = useRefresh();
  return useMutation({
    meta: { action: "team_changed", success: () => t("team.removed") },
    mutationFn: (userId: string) => api(`/team/members/${userId}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
};
