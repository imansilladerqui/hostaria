"use client";

import { Loading } from "@hostaria/design-system";
import { api, type User } from "@/lib/api";
import { problem, success } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { type Proposal, Proposals } from "@/modules/activity/proposals";
import { AppearancePanel } from "@/modules/platform/appearancePanel";
import { ConnectedAccess, type Connections } from "@/modules/platform/connections";
import { PasswordPanel } from "@/modules/platform/passwordPanel";
import { ProfileHeader } from "@/modules/platform/profileHeader";
import { squarePhoto } from "@/modules/platform/squarePhoto";
import { type Factors, TwoStep } from "@/modules/platform/twoStep";

const AccountPage = () => {
  const me = useData<User>("me");
  const proposals = useData<Proposal[]>("proposals");
  const factors = useData<Factors>("factors");
  const connections = useData<Connections>("connections");

  /** Runs a change, says how it went and reads everything again. */
  const run = async (action: () => Promise<unknown>, done: string) => {
    let failed = false;
    try {
      await action();
      success(done);
    } catch (cause) {
      failed = true;
      problem(cause);
    }
    await Promise.all([me, proposals, factors, connections].map((source) => source.reload()));
    return !failed;
  };

  const user = me.data;
  if (!user) return <Loading error={me.error} />;
  const twoStep = factors.data ? (
    <TwoStep data={factors.data} compulsory={user.isAdmin} onChange={run} />
  ) : null;

  if (user.secondFactorMissing) {
    return (
      <Shell user={user} title="Add your passkey">
        <p
          role="status"
          className="max-w-prose rounded-panel bg-action-tint p-group text-action-ink"
        >
          Administrators need two-step verification. Add a passkey to open the rest of hostar.ia.
        </p>
        {twoStep}
      </Shell>
    );
  }

  return (
    <Shell user={user} title="My account">
      <Proposals
        proposals={proposals.data ?? []}
        currentName={user.name}
        onDecide={(id, decision) =>
          run(
            () => api(`proposals/${id}/${decision}`, "POST"),
            decision === "confirm" ? "Change applied" : "Change discarded",
          )
        }
      />
      <ProfileHeader
        user={user}
        onSave={(name) => run(() => api("me/name", "PATCH", { name }), "Name saved")}
        onPhoto={(file) =>
          run(
            async () => api("me/avatar", "PUT", { image: await squarePhoto(file) }),
            "Photo saved",
          )
        }
        onRemovePhoto={() => run(() => api("me/avatar", "DELETE"), "Photo removed")}
      />
      <div className="grid items-start gap-section xl:grid-cols-2">
        {factors.data ? (
          <div className="grid gap-section">
            {twoStep}
            <PasswordPanel hasPasskey={factors.data.factors.length > 0} onChange={run} />
          </div>
        ) : null}
        {connections.data ? (
          <ConnectedAccess
            data={connections.data}
            onRevoke={(kind, id) =>
              run(() => api(`connections/${kind}/${id}`, "DELETE"), "Access closed")
            }
          />
        ) : null}
      </div>
      <AppearancePanel />
    </Shell>
  );
};

export default AccountPage;
