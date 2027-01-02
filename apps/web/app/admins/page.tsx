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
import { useT } from "@/lib/i18n";
import { problem, success } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { confirmWithPasskey } from "@/modules/platform/confirmWithPasskey";
import type { Factors } from "@/modules/platform/twoStep";

type Admin = { id: string; name: string; email: string; invited: boolean };
type Link = { email: string; url: string };

const AdminsPage = () => {
  const t = useT();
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
    if (!savedAs) return success(t("admins.invitationSentTo", { email }));
    toast(t("admins.noEmailServiceYetNothing", { savedAs }), {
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
        success(t("admins.isNoLongerAnAdministrator", { email: admin.email }));
        await admins.reload();
      } catch (cause) {
        setRemoveError(
          cause instanceof Error ? cause.message : t("admins.somethingWentWrongTryAgain"),
        );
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
        setAddError(
          cause instanceof Error ? cause.message : t("admins.somethingWentWrongTryAgain"),
        );
      }
      setBusy(false);
    })();
  };

  const myId = me.data.id;
  const columns: Column<Admin>[] = [
    {
      key: "name",
      header: t("admins.name"),
      value: (admin) => admin.name,
      render: (admin) => (
        <span className="flex min-w-0 items-center gap-item">
          <Avatar name={admin.name} />
          <span className="min-w-0 wrap-anywhere">
            <b className="mr-near">{admin.name}</b>
            {admin.id === myId ? <Badge tone="ok">{t("admins.you")}</Badge> : null}
          </span>
        </span>
      ),
      sortable: true,
      filter: "text",
    },
    {
      key: "email",
      header: t("admins.email"),
      value: (admin) => admin.email,
      sortable: true,
      filter: "text",
    },
    {
      key: "status",
      header: t("admins.status"),
      value: (admin) => (admin.invited ? t("admins.invited") : t("admins.active")),
      render: (admin) => (
        <Badge tone={admin.invited ? "neutral" : "ok"}>
          {admin.invited ? t("admins.invited") : t("admins.active")}
        </Badge>
      ),
      sortable: true,
      filter: "select",
    },
    {
      key: "actions",
      header: t("admins.actions"),
      value: () => "",
      render: (admin) =>
        admin.invited ? (
          <span className="flex gap-near">
            <IconButton
              icon="resend"
              label={t("admins.resendTheInvitationTo", { name: admin.name })}
              disabled={busy}
              onClick={() => setResending(admin)}
            />
            <IconButton
              icon="cancel"
              tone="danger"
              label={t("admins.cancelTheInvitationOf", { name: admin.name })}
              disabled={busy}
              onClick={() => setCancelling(admin)}
            />
          </span>
        ) : admin.id === myId ? null : (
          <IconButton
            icon="remove"
            tone="danger"
            label={t("admins.remove", { name: admin.name })}
            disabled={busy}
            onClick={() => setRemoving(admin)}
          />
        ),
    },
  ];

  return (
    <Shell user={me.data} title={t("admins.administrators")} wide>
      {link ? (
        <Panel
          title={t("admins.sendThisLinkTo", { email: link.email })}
          description={t("admins.itLetsThemChooseA")}
        >
          <CopyField
            label={t("admins.invitationLink")}
            value={link.url}
            onCopy={() => success(t("admins.linkCopied"))}
          />
          <span className="flex gap-near">
            <Button variant="primary" busy={busy} onClick={() => send(link)}>
              {t("admins.sendByEmail")}
            </Button>
            <Button onClick={() => setLink(undefined)}>{t("admins.done")}</Button>
          </span>
        </Panel>
      ) : null}
      <Panel
        action={
          <Button variant="primary" onClick={() => setAdding(true)}>
            {t("admins.addAdministrator")}
          </Button>
        }
      >
        <Table
          caption={t("admins.administrators")}
          columns={columns}
          rows={admins.data}
          rowKey={(admin) => admin.id}
          pageSize={20}
        />
      </Panel>
      {resending ? (
        <ConfirmModal
          title={t("admins.resendTheInvitationTo2", { name: resending.name })}
          description={t("admins.aNewLinkGoesTo", { email: resending.email })}
          confirm={t("admins.resendInvitation")}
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
          title={t("admins.cancelTheInvitationOf2", { name: cancelling.name })}
          description={t("admins.theLinkStopsWorkingAnd")}
          confirm={t("admins.cancelInvitation")}
          onClose={() => setCancelling(undefined)}
          onConfirm={() => {
            setCancelling(undefined);
            void run(() => api(`admins/${cancelling.id}/invitation`, "DELETE"));
          }}
        />
      ) : null}
      {removing ? (
        <ConfirmModal
          title={t("admins.remove2", { name: removing.name })}
          description={t("admins.theirAccountIsDeletedAnd")}
          confirm={t("admins.removeAdministrator")}
          busy={busy}
          error={removeError}
          onClose={() => {
            setRemoving(undefined);
            setRemoveError(undefined);
          }}
          onConfirm={(fields) => remove(removing, fields)}
        >
          {hasPasskey ? (
            <p className="text-muted">{t("admins.youWillConfirmItWith")}</p>
          ) : (
            <PasswordField
              label={t("admins.confirmWithYourPassword")}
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
          title={t("admins.addAnAdministrator")}
          description={t("admins.theyWillBeAbleTo")}
          error={addError}
          onClose={() => {
            setAdding(false);
            setAddError(undefined);
          }}
        >
          <form className="grid items-start gap-group sm:grid-cols-2" onSubmit={invite}>
            <TextField
              label={t("admins.name")}
              name="name"
              minLength={2}
              maxLength={120}
              required
              autoComplete="off"
            />
            <TextField
              label={t("admins.email")}
              name="email"
              type="email"
              required
              autoComplete="off"
              spellCheck={false}
            />
            {hasPasskey ? (
              <p className="text-muted sm:col-span-2">{t("admins.youWillConfirmItWith")}</p>
            ) : (
              <PasswordField
                label={t("admins.yourPassword")}
                name="password"
                autoComplete="current-password"
                required
              />
            )}
            <Button
              type="submit"
              variant="primary"
              busy={busy}
              className="mt-item justify-self-end sm:col-span-2"
            >
              {t("admins.createInvitationLink")}
            </Button>
          </form>
        </Modal>
      ) : null}
    </Shell>
  );
};

export default AdminsPage;
