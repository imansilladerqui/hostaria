"use client";

import { Button, ConfirmModal, CopyField, Panel, TextField } from "@hostaria/design-system";
import { type FormEvent, useEffect, useState } from "react";
import { success } from "@/lib/notice";
import { day } from "@/modules/hotels/desk";
import type { Screen } from "@/modules/hotels/hotelScreen";

export type ApiKey = { id: string; name: string; createdAt: string; lastUsedAt: string | null };

const copied = () => success("Copied");

/** What the hotel puts on its own website: a link for anyone, or a key for a developer. */
export const Website = ({
  hotelId,
  keys,
  busy,
  run,
}: {
  hotelId: string;
  keys: ApiKey[];
  busy: boolean;
  run: Screen<unknown>["run"];
}) => {
  const [origin, setOrigin] = useState("");
  const [created, setCreated] = useState<string>();
  const [removing, setRemoving] = useState<ApiKey>();

  useEffect(() => setOrigin(window.location.origin), []);

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name"));
    void run({
      path: "checkin/keys",
      method: "POST",
      body: { name },
      done: (answer) => {
        setCreated((answer as { key: string }).key);
        form.reset();
        return "Key created";
      },
    });
  };

  return (
    <Panel title="Your website">
      <div className="flex flex-col gap-section">
        <div className="flex flex-col gap-tight">
          <CopyField
            label="Link for a “Check in online” button"
            value={`${origin}/checkin/find?hotel=${hotelId}`}
            onCopy={copied}
          />
          <p className="text-small text-muted">
            Guests type their booking code and email, and the link is sent to them.
          </p>
        </div>
        <div className="flex flex-col gap-item">
          <p>
            <span className="block font-semibold">API keys</span>
            <span className="block text-small text-muted">
              For a developer to do check-in inside your website. Keep them on your server, never in
              the page.
            </span>
          </p>
          {keys.map((key) => (
            <div key={key.id} className="flex items-center justify-between gap-item">
              <span className="min-w-0 break-words">
                <span className="font-semibold">{key.name}</span>
                <span className="block text-small text-muted">
                  {key.lastUsedAt ? `Last used ${day(key.lastUsedAt)}` : "Never used"}
                </span>
              </span>
              <Button busy={busy} onClick={() => setRemoving(key)}>
                Remove key
              </Button>
            </div>
          ))}
          {created ? (
            <div className="flex flex-col gap-tight">
              <CopyField label="New key, shown only now" value={created} onCopy={copied} />
            </div>
          ) : null}
          <form onSubmit={create} className="flex flex-wrap items-end gap-item">
            <TextField
              label="Name of the new key"
              name="name"
              required
              maxLength={60}
              autoComplete="off"
              className="min-w-0 flex-1"
            />
            <Button type="submit" busy={busy}>
              Create key
            </Button>
          </form>
        </div>
      </div>
      {removing ? (
        <ConfirmModal
          title={`Remove the key ${removing.name}?`}
          description="Whatever uses it stops working at once."
          confirm="Remove key"
          onClose={() => setRemoving(undefined)}
          onConfirm={() => {
            setRemoving(undefined);
            setCreated(undefined);
            void run({
              path: `checkin/keys/${removing.id}`,
              method: "DELETE",
              done: "Key removed",
            });
          }}
        />
      ) : null}
    </Panel>
  );
};
