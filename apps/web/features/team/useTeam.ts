import { ROLES, type Role, teamInviteSchema } from "@hostaria/shared";
import { type FormEvent, useState } from "react";
import { ROLE_KEYS } from "@/features/session/roles";
import { useSession } from "@/features/session/useSession";
import { type FieldErrors, parseForm } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import {
  type SentInvitation,
  useChangeRole,
  useInviteMember,
  useRemoveMember,
  useResendInvitation,
  useRevokeInvitation,
  useTeamQuery,
} from "./useTeamQuery";

/**
 * Capa 2 · el equipo del hotel. Nadie entra sin una invitación de dirección: el enlace llega
 * por correo y, una vez, se enseña aquí para copiarlo. Tu propia fila no se toca (la API
 * tampoco lo permite): así el hotel nunca se queda sin dirección.
 */
export const useTeam = () => {
  const session = useSession();
  const { t, intl } = useTranslation();
  const query = useTeamQuery({ enabled: session.canEditSettings });
  const invite = useInviteMember();
  const resend = useResendInvitation();
  const revoke = useRevokeInvitation();
  const changeRole = useChangeRole();
  const remove = useRemoveMember();
  const [errors, setErrors] = useState<FieldErrors<"email" | "role">>({});
  const [sent, setSent] = useState<SentInvitation | null>(null);
  const [removing, setRemoving] = useState<{ userId: string; name: string } | null>(null);

  const date = new Intl.DateTimeFormat(intl, { day: "numeric", month: "long" });
  const roles = ROLES.map((role) => ({ value: role, label: t(ROLE_KEYS[role]) }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const parsed = parseForm(teamInviteSchema, Object.fromEntries(new FormData(form)), {}, t);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    invite.mutate(parsed.data, {
      onSuccess: (data) => {
        setSent(data);
        form.reset();
      },
    });
  };

  return {
    visible: session.canEditSettings,
    loading: query.isPending,
    roles,
    members: (query.data?.members ?? []).map((member) => ({
      ...member,
      roleLabel: t(ROLE_KEYS[member.role]),
      setRole: (role: Role) => changeRole.mutate({ userId: member.userId, role }),
      askRemove: () => setRemoving({ userId: member.userId, name: member.name }),
    })),
    invitations: (query.data?.invitations ?? []).map((invitation) => ({
      ...invitation,
      roleLabel: t(ROLE_KEYS[invitation.role]),
      when: invitation.expired
        ? t("team.expired")
        : t("team.expires", { date: date.format(new Date(invitation.expiresAt)) }),
      resend: () =>
        resend.mutate({ id: invitation.id, email: invitation.email }, { onSuccess: setSent }),
      revoke: () => revoke.mutate(invitation.id),
    })),
    busy: resend.isPending || revoke.isPending || changeRole.isPending,
    errors,
    submit,
    sending: invite.isPending,
    sent,
    closeSent: () => setSent(null),
    removing,
    removePending: remove.isPending,
    confirmRemove: () =>
      removing && remove.mutate(removing.userId, { onSuccess: () => setRemoving(null) }),
    cancelRemove: () => setRemoving(null),
  };
};

export type TeamState = ReturnType<typeof useTeam>;
