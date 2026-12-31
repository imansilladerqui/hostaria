"use client";

import {
  Avatar,
  Badge,
  Button,
  type Column,
  ConfirmModal,
  CopyField,
  IconButton,
  Loading,
  Modal,
  Panel,
  PasswordField,
  Table,
  TextField,
  toast,
} from "@hostaria/design-system";
import { type FormEvent, useState } from "react";
import { api, type User } from "@/lib/api";
import { problem, success } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { confirmWithPasskey } from "@/modules/platform/confirmWithPasskey";
import type { Factors } from "@/modules/platform/twoStep";

type Admin = { id: string; name: string; email: string; invited: boolean };
type Link = { email: string; url: string };

const AdminsPage = () => {
  const me = useData<User>("me");
  const admins = useData<Admin[]>("admins");
  const factors = useData<Factors>("factors");
  const [link, setLink] = useState<Link>();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Admin>();
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<Admin>();
  const [resending, setResending] = useState<Admin>();
  const [removeError, setRemoveError] = useState<string>();
  const [addError, setAddError] = useState<string>();

  if (!me.data || !admins.data || !factors.data) {
    return <Loading error={me.error ?? admins.error ?? factors.error} />;
  }
  const hasPasskey = factors.data.factors.length > 0;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      problem(cause);
    }
    await admins.reload();
    setBusy(false);
  };

  const delivered = (email: string, { savedAs }: { savedAs?: string }) => {
    // It has gone: the link is no longer needed on screen.
    setLink(undefined);
    if (!savedAs) return success(`Invitation sent to ${email}`);
    toast(`No email service yet: nothing was sent. The message is in ${savedAs}`, {
      duration: 15_000,
    });
  };

  const send = ({ email, url }: Link) =>
    run(async () => {
      const token = new URL(url).hash.slice(1);
      delivered(email, await api("invitations/send", "POST", { token }));
    });

  const resend = ({ id, email }: Admin) =>
    run(async () => delivered(email, await api(`admins/${id}/invitation/resend`, "POST")));

  const remove = (admin: Admin, fields: object) => {
    setBusy(true);
    setRemoveError(undefined);
    void (async () => {
      try {
        const proof = hasPasskey ? await confirmWithPasskey() : fields;
        await api(`admins/${admin.id}/remove`, "POST", proof);
        setRemoving(undefined);
        success(`${admin.email} is no longer an administrator`);
        await admins.reload();
      } catch (cause) {
        setRemoveError(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
      }
      setBusy(false);
    })();
  };

  const invite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setAddError(undefined);
    void (async () => {
      try {
        const proof = hasPasskey ? await confirmWithPasskey() : {};
        setLink(await api<Link>("admins", "POST", { ...form, ...proof }));
        setAdding(false);
        await admins.reload();
      } catch (cause) {
        // Inside the modal, where it can be read and acted on.
        setAddError(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
      }
      setBusy(false);
    })();
  };

  const myId = me.data.id;
  const columns: Column<Admin>[] = [
    {
      key: "name",
      header: "Name",
      value: (admin) => admin.name,
      render: (admin) => (
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={admin.name} />
          <span className="min-w-0 wrap-anywhere">
            <b className="mr-2">{admin.name}</b>
            {admin.id === myId ? <Badge tone="ok">You</Badge> : null}
          </span>
        </span>
      ),
      sortable: true,
      filter: "text",
    },
    {
      key: "email",
      header: "Email",
      value: (admin) => admin.email,
      sortable: true,
      filter: "text",
    },
    {
      key: "status",
      header: "Status",
      value: (admin) => (admin.invited ? "Invited" : "Active"),
      render: (admin) => (
        <Badge tone={admin.invited ? "neutral" : "ok"}>
          {admin.invited ? "Invited" : "Active"}
        </Badge>
      ),
      sortable: true,
      filter: "select",
    },
    {
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (admin) =>
        admin.invited ? (
          <span className="flex gap-2">
            <IconButton
              icon="resend"
              label={`Resend the invitation to ${admin.name}`}
              disabled={busy}
              onClick={() => setResending(admin)}
            />
            <IconButton
              icon="cancel"
              tone="danger"
              label={`Cancel the invitation of ${admin.name}`}
              disabled={busy}
              onClick={() => setCancelling(admin)}
            />
          </span>
        ) : admin.id === myId ? null : (
          <IconButton
            icon="remove"
            tone="danger"
            label={`Remove ${admin.name}`}
            disabled={busy}
            onClick={() => setRemoving(admin)}
          />
        ),
    },
  ];

  return (
    <Shell user={me.data} title="Administrators" wide>
      {link ? (
        <Panel
          title={`Send this link to ${link.email}`}
          description="It lets them choose a password. It works once, for 24 hours, and is not shown again."
        >
          <CopyField
            label="Invitation link"
            value={link.url}
            onCopy={() => success("Link copied")}
          />
          <span className="flex gap-2">
            <Button variant="primary" disabled={busy} onClick={() => send(link)}>
              Send by email
            </Button>
            <Button onClick={() => setLink(undefined)}>Done</Button>
          </span>
        </Panel>
      ) : null}
      <Panel
        title="Who can administer hostar.ia"
        action={
          <Button variant="primary" onClick={() => setAdding(true)}>
            Add administrator
          </Button>
        }
      >
        <Table
          caption="Administrators"
          columns={columns}
          rows={admins.data}
          rowKey={(admin) => admin.id}
          pageSize={20}
        />
      </Panel>
      {resending ? (
        <ConfirmModal
          title={`Resend the invitation to ${resending.name}?`}
          description={`A new link goes to ${resending.email}. The previous one stops working.`}
          confirm="Resend invitation"
          tone="primary"
          onClose={() => setResending(undefined)}
          onConfirm={() => {
            setResending(undefined);
            void resend(resending);
          }}
        />
      ) : null}
      {cancelling ? (
        <ConfirmModal
          title={`Cancel the invitation of ${cancelling.name}?`}
          description="The link stops working and the account is deleted."
          confirm="Cancel invitation"
          onClose={() => setCancelling(undefined)}
          onConfirm={() => {
            setCancelling(undefined);
            void run(() => api(`admins/${cancelling.id}/invitation`, "DELETE"));
          }}
        />
      ) : null}
      {removing ? (
        <ConfirmModal
          title={`Remove ${removing.name}?`}
          description="Their account is deleted and they are signed out at once."
          confirm="Remove administrator"
          busy={busy}
          error={removeError}
          onClose={() => {
            setRemoving(undefined);
            setRemoveError(undefined);
          }}
          onConfirm={(fields) => remove(removing, fields)}
        >
          {hasPasskey ? (
            <p className="text-muted">You will confirm it with your passkey.</p>
          ) : (
            <PasswordField
              label="Confirm with your password"
              name="password"
              autoComplete="current-password"
              required
              autoFocus
            />
          )}
        </ConfirmModal>
      ) : null}
      {adding ? (
        <Modal
          title="Add an administrator"
          description="They will be able to do everything you can."
          error={addError}
          onClose={() => {
            setAdding(false);
            setAddError(undefined);
          }}
        >
          <form className="grid items-start gap-4 sm:grid-cols-2" onSubmit={invite}>
            <TextField
              label="Name"
              name="name"
              minLength={2}
              maxLength={120}
              required
              autoComplete="off"
            />
            <TextField
              label="Email"
              name="email"
              type="email"
              required
              autoComplete="off"
              spellCheck={false}
            />
            {hasPasskey ? (
              <p className="text-muted sm:col-span-2">You will confirm it with your passkey.</p>
            ) : (
              <PasswordField
                label="Your password"
                name="password"
                autoComplete="current-password"
                required
              />
            )}
            <Button
              type="submit"
              variant="primary"
              disabled={busy}
              className="mt-3 justify-self-end sm:col-span-2"
            >
              Create invitation link
            </Button>
          </form>
        </Modal>
      ) : null}
    </Shell>
  );
};

export default AdminsPage;
