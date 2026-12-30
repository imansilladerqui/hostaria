import {
  type Invitation,
  invitationSchema,
  type JoinInput,
  type SignupInput,
} from "@hostaria/shared";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { defineQuery, useApiQuery } from "@/lib/query";
import { useTranslation } from "@/lib/useTranslation";

/**
 * Capa 1 · el enlace de alta. El token va en el cuerpo de un POST, nunca en la URL de la
 * petición: las URL se quedan en los registros de los servidores.
 */
const invitationQuery = defineQuery({
  key: (token: string) => ["invitation", token],
  fetch: (token: string): Promise<Invitation> =>
    api("/signup/check", { method: "POST", body: { token }, schema: invitationSchema }),
  ready: (token) => token.length > 0,
});

export const useInvitationQuery = (token: string) => useApiQuery(invitationQuery, token);

export const useSignupMutation = () => {
  const { t } = useTranslation();
  return useMutation({
    meta: { action: "signup_completed", success: () => t("signup.done") },
    mutationFn: (input: SignupInput) => api("/signup", { method: "POST", body: input }),
  });
};

/** Unirse al equipo de un hotel que ya existe (enlace que manda su dirección). */
export const useJoinMutation = (hotel: string) => {
  const { t } = useTranslation();
  return useMutation({
    meta: { action: "team_joined", success: () => t("signup.join.done", { hotel }) },
    mutationFn: (input: JoinInput) => api("/signup/join", { method: "POST", body: input }),
  });
};
