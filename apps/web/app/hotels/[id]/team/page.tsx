"use client";

import { Button, CopyField, Loading, Modal, Panel, toast } from "@hostaria/design-system";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api, type User } from "@/lib/api";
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
    if (!savedAs) return success(`Email sent to ${email}`);
    toast(`No email service yet: nothing was sent. The message is in ${savedAs}`, {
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
      setInviteError(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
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
          title={`Link for ${link.email}`}
          description="It was also emailed. It works once, for 24 hours, and is not shown again."
        >
          <CopyField
            label="Invitation link"
            value={link.url}
            onCopy={() => success("Link copied")}
          />
          <span>
            <Button onClick={() => setLink(undefined)}>Done</Button>
          </span>
        </Panel>
      ) : null}
      <Team
        action={
          canManage ? (
            <Button variant="primary" onClick={() => setInviting(true)}>
              Invite someone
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
            success(`${person.name} is no longer on the team`);
          })
        }
      />
      {inviting ? (
        <Modal
          title="Invite someone"
          description="They get an email with what they need to get in."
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
