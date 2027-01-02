"use client";

import {
  Avatar,
  Badge,
  Button,
  type Column,
  ConfirmModal,
  IconButton,
  Panel,
  SelectField,
  Table,
  TextField,
} from "@hostaria/design-system";
import { type FormEvent, type ReactNode, useState } from "react";
import { useT } from "@/lib/i18n";

export type Role = "manager" | "reception";
export type Person = { id: string; name: string; email: string; role: Role; invited: boolean };

export const ROLES = { manager: "hotels.manager", reception: "hotels.reception" } as const;

/** Who works at the hotel, and for managers, how to change it. */
export const Team = ({
  people,
  you,
  canManage,
  busy,
  onResend,
  onRemove,
  action,
}: {
  people: Person[];
  you: string;
  canManage: boolean;
  busy: boolean;
  onResend: (person: Person) => void;
  onRemove: (person: Person) => void;
  /** Shown in the header of the table. */
  action?: ReactNode;
}) => {
  const t = useT();
  const [asking, setAsking] = useState<{ about: "resend" | "remove"; person: Person }>();
  const close = () => setAsking(undefined);

  const actions = (person: Person) => {
    if (person.id === you) return null;
    return (
      <span className="flex gap-near">
        {person.invited ? (
          <IconButton
            icon="resend"
            label={t("hotels.resendTheInvitationTo", { name: person.name })}
            disabled={busy}
            onClick={() => setAsking({ about: "resend", person })}
          />
        ) : null}
        <IconButton
          icon="remove"
          tone="danger"
          label={t("hotels.remove", { name: person.name })}
          disabled={busy}
          onClick={() => setAsking({ about: "remove", person })}
        />
      </span>
    );
  };

  const columns: Column<Person>[] = [
    {
      key: "name",
      header: t("hotels.name"),
      value: (person) => person.name,
      render: (person) => (
        <span className="flex min-w-0 items-center gap-item">
          <Avatar name={person.name} />
          <span className="min-w-0 wrap-anywhere">
            <b className="mr-near">{person.name}</b>
            {person.id === you ? <Badge tone="ok">{t("hotels.you")}</Badge> : null}
          </span>
        </span>
      ),
      sortable: true,
      filter: "text",
    },
    {
      key: "email",
      header: t("hotels.email"),
      value: (person) => person.email,
      sortable: true,
      filter: "text",
    },
    {
      key: "role",
      header: t("hotels.role"),
      value: (person) => t(ROLES[person.role]),
      render: (person) => (
        <Badge tone={person.role === "manager" ? "action" : "neutral"}>
          {t(ROLES[person.role])}
        </Badge>
      ),
      sortable: true,
      filter: "select",
    },
    {
      key: "status",
      header: t("hotels.status"),
      value: (person) => (person.invited ? t("hotels.invited") : t("hotels.active")),
      render: (person) => (
        <Badge tone={person.invited ? "neutral" : "ok"}>
          {person.invited ? t("hotels.invited") : t("hotels.active")}
        </Badge>
      ),
      filter: "select",
    },
  ];
  if (canManage) {
    columns.push({
      key: "actions",
      header: t("hotels.actions"),
      value: () => "",
      render: actions,
    });
  }

  return (
    <Panel action={action}>
      <Table
        caption={t("hotels.team")}
        columns={columns}
        rows={people}
        rowKey={(person) => person.id}
        pageSize={20}
        empty={t("hotels.nobodyIsOnTheTeam")}
      />
      {asking?.about === "resend" ? (
        <ConfirmModal
          title={t("hotels.resendTheInvitationTo2", { name: asking.person.name })}
          description={t("hotels.aNewLinkGoesTo", { email: asking.person.email })}
          confirm={t("hotels.resendInvitation")}
          tone="primary"
          onClose={close}
          onConfirm={() => {
            close();
            onResend(asking.person);
          }}
        />
      ) : null}
      {asking?.about === "remove" ? (
        <ConfirmModal
          title={t("hotels.removeFromThisHotel", { name: asking.person.name })}
          description={t("hotels.theyLoseAccessToIt")}
          confirm={t("hotels.removeFromHotel")}
          onClose={close}
          onConfirm={() => {
            close();
            onRemove(asking.person);
          }}
        />
      ) : null}
    </Panel>
  );
};

export const InviteForm = ({
  busy,
  onInvite,
}: {
  busy: boolean;
  onInvite: (person: Record<string, FormDataEntryValue>) => void;
}) => {
  const t = useT();
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onInvite(Object.fromEntries(new FormData(event.currentTarget)));
  };
  return (
    <form onSubmit={send} className="grid items-start gap-group sm:grid-cols-2">
      <TextField
        label={t("hotels.name")}
        name="name"
        autoComplete="off"
        minLength={2}
        maxLength={120}
        required
      />
      <TextField
        label={t("hotels.email")}
        name="email"
        autoComplete="off"
        type="email"
        required
        spellCheck={false}
      />
      <SelectField label={t("hotels.role")} name="role">
        <option value="reception">{t(ROLES.reception)}</option>
        <option value="manager">{t(ROLES.manager)}</option>
      </SelectField>
      <Button
        type="submit"
        variant="primary"
        busy={busy}
        className="mt-item justify-self-end sm:col-span-2"
      >
        {t("hotels.sendInvitation")}
      </Button>
    </form>
  );
};
