"use client";

import { Avatar, Badge, Button, Panel, Row, TextField } from "@hostaria/design-system";
import { type FormEvent, useState } from "react";
import { SelectField } from "./hotelForm";

export type Role = "manager" | "reception";
export type Person = { id: string; name: string; email: string; role: Role; invited: boolean };

export const ROLES: Record<Role, string> = { manager: "Manager", reception: "Reception" };
const ROLE_OPTIONS = [
  { value: "reception", label: ROLES.reception },
  { value: "manager", label: ROLES.manager },
];

/** Who works at the hotel, and for managers, how to change it. */
export const Team = ({
  people,
  you,
  canManage,
  busy,
  onResend,
  onRemove,
}: {
  people: Person[];
  you: string;
  canManage: boolean;
  busy: boolean;
  onResend: (person: Person) => void;
  onRemove: (person: Person) => void;
}) => {
  const [removing, setRemoving] = useState<string>();
  return (
    <Panel title="Team">
      {people.length === 0 ? <p className="text-muted">Nobody is on the team yet.</p> : null}
      <div>
        {people.map((person) => (
          <Row key={person.id}>
            <span className="flex min-w-0 items-center gap-3">
              <Avatar name={person.name} />
              <span className="min-w-0 wrap-anywhere">
                <b className="mr-2">{person.name}</b>
                <Badge tone={person.role === "manager" ? "action" : "neutral"}>
                  {ROLES[person.role]}
                </Badge>{" "}
                {person.invited ? <Badge>Invited</Badge> : null}
                {person.id === you ? <Badge tone="ok">You</Badge> : null}
                <span className="block text-muted">{person.email}</span>
              </span>
            </span>
            {!canManage || person.id === you ? null : removing === person.id ? (
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">Remove them from this hotel?</span>
                <Button
                  variant="danger"
                  disabled={busy}
                  onClick={() => {
                    setRemoving(undefined);
                    onRemove(person);
                  }}
                >
                  Yes, remove
                </Button>
                <Button onClick={() => setRemoving(undefined)}>Cancel</Button>
              </span>
            ) : (
              <span className="flex flex-wrap gap-2">
                {person.invited ? (
                  <Button disabled={busy} onClick={() => onResend(person)}>
                    Resend
                  </Button>
                ) : null}
                <Button variant="danger" disabled={busy} onClick={() => setRemoving(person.id)}>
                  Remove
                </Button>
              </span>
            )}
          </Row>
        ))}
      </div>
    </Panel>
  );
};

export const InviteForm = ({
  busy,
  onInvite,
}: {
  busy: boolean;
  onInvite: (person: Record<string, FormDataEntryValue>, form: HTMLFormElement) => void;
}) => {
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onInvite(Object.fromEntries(new FormData(event.currentTarget)), event.currentTarget);
  };
  return (
    <Panel title="Invite someone" description="They get an email with what they need to get in.">
      <form onSubmit={send} className="flex flex-col gap-4">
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
        <SelectField label="Role" name="role" options={ROLE_OPTIONS} />
        <Button type="submit" variant="primary" disabled={busy}>
          Send invitation
        </Button>
      </form>
    </Panel>
  );
};
