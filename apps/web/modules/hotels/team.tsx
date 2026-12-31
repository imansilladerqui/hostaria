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

export type Role = "manager" | "reception";
export type Person = { id: string; name: string; email: string; role: Role; invited: boolean };

export const ROLES: Record<Role, string> = { manager: "Manager", reception: "Reception" };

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
  const [asking, setAsking] = useState<{ about: "resend" | "remove"; person: Person }>();
  const close = () => setAsking(undefined);

  const actions = (person: Person) => {
    if (person.id === you) return null;
    return (
      <span className="flex gap-2">
        {person.invited ? (
          <IconButton
            icon="resend"
            label={`Resend the invitation to ${person.name}`}
            disabled={busy}
            onClick={() => setAsking({ about: "resend", person })}
          />
        ) : null}
        <IconButton
          icon="remove"
          tone="danger"
          label={`Remove ${person.name}`}
          disabled={busy}
          onClick={() => setAsking({ about: "remove", person })}
        />
      </span>
    );
  };

  const columns: Column<Person>[] = [
    {
      key: "name",
      header: "Name",
      value: (person) => person.name,
      render: (person) => (
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={person.name} />
          <span className="min-w-0 wrap-anywhere">
            <b className="mr-2">{person.name}</b>
            {person.id === you ? <Badge tone="ok">You</Badge> : null}
          </span>
        </span>
      ),
      sortable: true,
      filter: "text",
    },
    {
      key: "email",
      header: "Email",
      value: (person) => person.email,
      sortable: true,
      filter: "text",
    },
    {
      key: "role",
      header: "Role",
      value: (person) => ROLES[person.role],
      render: (person) => (
        <Badge tone={person.role === "manager" ? "action" : "neutral"}>{ROLES[person.role]}</Badge>
      ),
      sortable: true,
      filter: "select",
    },
    {
      key: "status",
      header: "Status",
      value: (person) => (person.invited ? "Invited" : "Active"),
      render: (person) => (
        <Badge tone={person.invited ? "neutral" : "ok"}>
          {person.invited ? "Invited" : "Active"}
        </Badge>
      ),
      filter: "select",
    },
  ];
  if (canManage) {
    columns.push({
      key: "actions",
      header: "Actions",
      value: () => "",
      render: actions,
    });
  }

  return (
    <Panel title="Team" action={action}>
      <Table
        caption="Team"
        columns={columns}
        rows={people}
        rowKey={(person) => person.id}
        pageSize={20}
        empty="Nobody is on the team yet."
      />
      {asking?.about === "resend" ? (
        <ConfirmModal
          title={`Resend the invitation to ${asking.person.name}?`}
          description={`A new link goes to ${asking.person.email}. The previous one stops working.`}
          confirm="Resend invitation"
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
          title={`Remove ${asking.person.name} from this hotel?`}
          description="They lose access to it at once."
          confirm="Remove from hotel"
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
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onInvite(Object.fromEntries(new FormData(event.currentTarget)));
  };
  return (
    <form onSubmit={send} className="grid items-start gap-4 sm:grid-cols-2">
      <TextField
        label="Name"
        name="name"
        autoComplete="off"
        minLength={2}
        maxLength={120}
        required
      />
      <TextField
        label="Email"
        name="email"
        autoComplete="off"
        type="email"
        required
        spellCheck={false}
      />
      <SelectField label="Role" name="role">
        <option value="reception">{ROLES.reception}</option>
        <option value="manager">{ROLES.manager}</option>
      </SelectField>
      <Button
        type="submit"
        variant="primary"
        disabled={busy}
        className="mt-3 justify-self-end sm:col-span-2"
      >
        Send invitation
      </Button>
    </form>
  );
};
