"use client";

import { Button, ConfirmModal, CopyField, Panel, TextField } from "@hostaria/design-system";
import { type FormEvent, useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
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
  const t = useT();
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
        return t("checkin.keyCreated");
      },
    });
  };

  return (
    <Panel title={t("checkin.yourWebsite")}>
      <div className="flex flex-col gap-section">
        <div className="flex flex-col gap-tight">
          <CopyField
            label={t("checkin.linkForACheckIn")}
            value={`${origin}/checkin/find?hotel=${hotelId}`}
            onCopy={copied}
          />
          <p className="text-small text-muted">{t("checkin.guestsTypeTheirBookingCode")}</p>
        </div>
        <div className="flex flex-col gap-item">
          <p>
            <span className="block font-semibold">{t("checkin.apiKeys")}</span>
            <span className="block text-small text-muted">{t("checkin.forADeveloperToDo")}</span>
          </p>
          {keys.map((key) => (
            <div key={key.id} className="flex items-center justify-between gap-item">
              <span className="min-w-0 break-words">
                <span className="font-semibold">{key.name}</span>
                <span className="block text-small text-muted">
                  {key.lastUsedAt
                    ? t("checkin.lastUsed", { day: day(key.lastUsedAt) })
                    : t("checkin.neverUsed")}
                </span>
              </span>
              <Button busy={busy} onClick={() => setRemoving(key)}>
                {t("checkin.removeKey")}
              </Button>
            </div>
          ))}
          {created ? (
            <div className="flex flex-col gap-tight">
              <CopyField label={t("checkin.newKeyShownOnlyNow")} value={created} onCopy={copied} />
            </div>
          ) : null}
          <form onSubmit={create} className="flex flex-wrap items-end gap-item">
            <TextField
              label={t("checkin.nameOfTheNewKey")}
              name="name"
              required
              maxLength={60}
              autoComplete="off"
              className="min-w-0 flex-1"
            />
            <Button type="submit" busy={busy}>
              {t("checkin.createKey")}
            </Button>
          </form>
        </div>
      </div>
      {removing ? (
        <ConfirmModal
          title={t("checkin.removeTheKey", { name: removing.name })}
          description={t("checkin.whateverUsesItStopsWorking")}
          confirm="Remove key"
          onClose={() => setRemoving(undefined)}
          onConfirm={() => {
            setRemoving(undefined);
            setCreated(undefined);
            void run({
              path: `checkin/keys/${removing.id}`,
              method: "DELETE",
              done: t("checkin.keyRemoved"),
            });
          }}
        />
      ) : null}
    </Panel>
  );
};
