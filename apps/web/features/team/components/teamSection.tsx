"use client";

import type { Role } from "@hostaria/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Empty, Section, Table } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { useTranslation } from "@/lib/useTranslation";
import { type TeamState, useTeam } from "../useTeam";
import { InvitationLinkBox } from "./invitationLink";

/** Capa 3 · Ajustes → Equipo. Solo pinta: todo lo que decide vive en useTeam. */
export const TeamSection = () => {
  const state = useTeam();
  const { t } = useTranslation();
  if (!state.visible) return null;
  return (
    <Section title={t("team.title")} description={t("team.description")}>
      {state.loading ? <Loading label={t("team.title")} /> : <Members state={state} />}
      <InviteForm state={state} />
      <Pending state={state} />
      <Confirm
        open={state.removing !== null}
        title={t("team.removeTitle", { name: state.removing?.name ?? "" })}
        confirmLabel={t("team.remove")}
        pending={state.removePending}
        onConfirm={state.confirmRemove}
        onClose={state.cancelRemove}
      >
        {t("team.removeBody")}
      </Confirm>
    </Section>
  );
};

const Members = ({ state }: { state: TeamState }) => {
  const { t } = useTranslation();
  return (
    <Table>
      <thead>
        <tr>
          <th>{t("team.name")}</th>
          <th>{t("team.email")}</th>
          <th>{t("team.role")}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {state.members.map((member) => (
          <tr key={member.userId}>
            <td className="whitespace-nowrap font-medium">
              {member.name} {member.you && <Badge tone="action">{t("team.you")}</Badge>}
            </td>
            <td className="text-subtle">{member.email}</td>
            <td>
              {member.you ? (
                member.roleLabel
              ) : (
                <Select
                  aria-label={t("team.role")}
                  className="h-9 w-40"
                  value={member.role}
                  disabled={state.busy}
                  onChange={(event) => member.setRole(event.target.value as Role)}
                >
                  {state.roles.map((role) => (
                    <option key={role.value} value={role.value}>
                      {role.label}
                    </option>
                  ))}
                </Select>
              )}
            </td>
            <td className="whitespace-nowrap text-right">
              {!member.you && (
                <Button variant="ghost" onClick={member.askRemove}>
                  {t("team.remove")}
                </Button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
};

const InviteForm = ({ state }: { state: TeamState }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-display font-semibold">{t("team.invite.title")}</h3>
      <form
        onSubmit={state.submit}
        noValidate
        className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_200px_auto]"
      >
        <Field label={t("team.email")} error={state.errors.email}>
          <Input name="email" type="email" autoComplete="off" required />
        </Field>
        <Field label={t("team.role")} error={state.errors.role}>
          <Select name="role" defaultValue="reception">
            {state.roles.map((role) => (
              <option key={role.value} value={role.value}>
                {role.label}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" variant="primary" disabled={state.sending}>
          {state.sending ? t("team.invite.sending") : t("team.invite.submit")}
        </Button>
      </form>
      {state.sent && <InvitationLinkBox sent={state.sent} onClose={state.closeSent} />}
    </div>
  );
};

const Pending = ({ state }: { state: TeamState }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-display font-semibold">{t("team.pending")}</h3>
      {state.invitations.length === 0 ? (
        <Empty>{t("team.pendingNone")}</Empty>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {state.invitations.map((invitation) => (
            <li key={invitation.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="mr-auto">
                <span className="font-medium">{invitation.email}</span>{" "}
                <span className="text-muted">· {invitation.roleLabel}</span>
              </span>
              <Badge tone={invitation.expired ? "danger" : "pending"}>{invitation.when}</Badge>
              <Button variant="ghost" disabled={state.busy} onClick={invitation.resend}>
                {t("team.resend")}
              </Button>
              <Button variant="ghost" disabled={state.busy} onClick={invitation.revoke}>
                {t("team.revoke")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
