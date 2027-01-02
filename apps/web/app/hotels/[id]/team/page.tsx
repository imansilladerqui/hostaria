"use client";

import { Button, CopyField, Loading, Modal, Panel, toast } from "@hostaria/design-system";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api, type User } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { problem, success } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { HotelCrumbs } from "@/modules/hotels/hotelCrumbs";
import { HotelTabs } from "@/modules/hotels/hotelTabs";
import { InviteForm, type Person, Team } from "@/modules/hotels/team";

type Hotel = { name: string; canManage: boolean; team: Person[] };
/** What the server says after inviting. `url` comes to administrators only. */
type Invited = { email: string; url?: string; savedAs?: string };

const TeamPage = () => {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const path = `hotels/${encodeURIComponent(id)}`;
  const me = useData<User>("me");
  const hotel = useData<Hotel>(path);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<Invited>();
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string>();

  if (!me.data || !hotel.data) return <Loading error={me.error ?? hotel.error} />;
  const { canManage, team } = hotel.data;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      problem(cause);
    }
    await hotel.reload();
    setBusy(false);
  };

  const told = ({ email, savedAs }: Invited) => {
    if (!savedAs) return success(t("hotels.emailSentTo", { email }));
    toast(t("hotels.noEmailServiceYetNothing", { savedAs }), {
      duration: 15_000,
    });
  };

  const invite = async (person: object) => {
    setBusy(true);
    setInviteError(undefined);
    try {
      const invited = await api<Invited>(`${path}/staff`, "POST", person);
      setInviting(false);
      setLink(invited);
      told(invited);
    } catch (cause) {
      setInviteError(
        cause instanceof Error ? cause.message : t("hotels.somethingWentWrongTryAgain"),
      );
    }
    await hotel.reload();
    setBusy(false);
  };

  return (
    <Shell
      user={me.data}
      title={hotel.data.name}
      wide
      breadcrumbs={<HotelCrumbs id={id} hotel={hotel.data.name} />}
    >
      <HotelTabs id={id} />
      {link?.url ? (
        <Panel
          title={t("hotels.linkFor", { email: link.email })}
          description={t("hotels.itWasAlsoEmailedIt")}
        >
          <CopyField
            label={t("hotels.invitationLink")}
            value={link.url}
            onCopy={() => success(t("hotels.linkCopied"))}
          />
          <span>
            <Button onClick={() => setLink(undefined)}>{t("hotels.done")}</Button>
          </span>
        </Panel>
      ) : null}
      <Team
        action={
          canManage ? (
            <Button variant="primary" onClick={() => setInviting(true)}>
              {t("hotels.inviteSomeone")}
            </Button>
          ) : null
        }
        people={team}
        you={me.data.id}
        canManage={canManage}
        busy={busy}
        onResend={(person) =>
          run(async () => told(await api(`${path}/staff/${person.id}/resend`, "POST")))
        }
        onRemove={(person) =>
          run(async () => {
            await api(`${path}/staff/${person.id}`, "DELETE");
            success(t("hotels.isNoLongerOnThe", { name: person.name }));
          })
        }
      />
      {inviting ? (
        <Modal
          title={t("hotels.inviteSomeone")}
          description={t("hotels.theyGetAnEmailWith")}
          error={inviteError}
          onClose={() => {
            setInviting(false);
            setInviteError(undefined);
          }}
        >
          <InviteForm busy={busy} onInvite={invite} />
        </Modal>
      ) : null}
    </Shell>
  );
};

export default TeamPage;
