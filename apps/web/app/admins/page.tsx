"use client";

import {
  Avatar,
  Badge,
  Button,
  CopyField,
  Loading,
  Panel,
  PasswordField,
  Row,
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

  const remove = (event: FormEvent<HTMLFormElement>, admin: Admin) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    void run(async () => {
      const proof = hasPasskey ? await confirmWithPasskey() : form;
      await api(`admins/${admin.id}/remove`, "POST", proof);
      setRemoving(undefined);
      success(`${admin.email} is no longer an administrator`);
    });
  };

  const invite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = Object.fromEntries(new FormData(element));
    void run(async () => {
      const proof = hasPasskey ? await confirmWithPasskey() : {};
      setLink(await api<Link>("admins", "POST", { ...form, ...proof }));
      element.reset();
    });
  };

  return (
    <Shell user={me.data} title="Administrators">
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
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Who can administer hostar.ia">
          <div>
            {admins.data.map((admin) => (
              <Row key={admin.id}>
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar name={admin.name} />
                  <span className="min-w-0 wrap-anywhere">
                    <b className="mr-2">{admin.name}</b>
                    {admin.invited ? <Badge>Invited</Badge> : null}
                    {admin.id === me.data?.id ? <Badge tone="ok">You</Badge> : null}
                    <span className="block text-muted">{admin.email}</span>
                  </span>
                </span>
                {admin.invited ? (
                  <span className="flex flex-wrap gap-2">
                    <Button disabled={busy} onClick={() => resend(admin)}>
                      Resend
                    </Button>
                    <Button
                      variant="danger"
                      disabled={busy}
                      onClick={() => run(() => api(`admins/${admin.id}/invitation`, "DELETE"))}
                    >
                      Cancel invitation
                    </Button>
                  </span>
                ) : admin.id === me.data?.id ? null : (
                  <Button variant="danger" disabled={busy} onClick={() => setRemoving(admin)}>
                    Remove
                  </Button>
                )}
              </Row>
            ))}
          </div>
          {removing ? (
            <form
              key={removing.id}
              onSubmit={(event) => remove(event, removing)}
              className="flex animate-rise flex-col gap-4 rounded-panel bg-ground p-4"
            >
              <p className="font-semibold wrap-anywhere">
                Remove {removing.name}? Their account is deleted and they are signed out at once.
              </p>
              {hasPasskey ? null : (
                <PasswordField
                  label="Confirm with your password"
                  name="password"
                  autoComplete="current-password"
                  required
                  autoFocus
                  className="max-w-sm"
                />
              )}
              <div className="flex gap-2">
                <Button type="submit" variant="primary" disabled={busy}>
                  Remove administrator
                </Button>
                <Button disabled={busy} onClick={() => setRemoving(undefined)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}
        </Panel>
        <Panel
          title="Add an administrator"
          description="They will be able to do everything you can."
        >
          <form className="flex flex-col gap-4" onSubmit={invite}>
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
              <p className="text-muted">You will confirm it with your passkey.</p>
            ) : (
              <PasswordField
                label="Your password"
                name="password"
                autoComplete="current-password"
                required
              />
            )}
            <Button type="submit" variant="primary" disabled={busy}>
              Create invitation link
            </Button>
          </form>
        </Panel>
      </div>
    </Shell>
  );
};

export default AdminsPage;
