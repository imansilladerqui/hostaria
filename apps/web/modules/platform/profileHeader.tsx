"use client";

import { Avatar, Badge, Button, TextField } from "@hostaria/design-system";
import { type ChangeEvent, type FormEvent, useRef, useState } from "react";
import type { User } from "@/lib/api";
import { useT } from "@/lib/i18n";

/** Only offers to save once there is something to save. */
const NameForm = ({ current, onSave }: { current: string; onSave: (name: string) => void }) => {
  const t = useT();
  const [name, setName] = useState(current);
  const changed = name.trim() !== current;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (changed) onSave(name);
  };

  return (
    <form className="flex w-full items-end gap-item md:w-auto md:min-w-96" onSubmit={submit}>
      <TextField
        label={t("account.yourName")}
        name="name"
        autoComplete="name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        minLength={2}
        maxLength={120}
        required
        className="min-w-0 flex-1"
      />
      <Button type="submit" variant="primary" disabled={!changed}>
        {t("account.saveName")}
      </Button>
    </form>
  );
};

/** Who you are, and what you can change about it. */
export const ProfileHeader = ({
  user,
  onSave,
  onPhoto,
  onRemovePhoto,
}: {
  user: User;
  onSave: (name: string) => void;
  onPhoto: (file: File) => void;
  onRemovePhoto: () => void;
}) => {
  const t = useT();
  const picker = useRef<HTMLInputElement>(null);

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const [file] = event.target.files ?? [];
    // Emptied so that choosing the same file again still counts as a change.
    event.target.value = "";
    if (file) onPhoto(file);
  };

  return (
    <section className="flex flex-wrap items-center justify-between gap-section rounded-panel border border-line bg-surface p-section sm:p-section">
      <div className="flex min-w-0 items-center gap-group">
        <Avatar name={user.name} src={user.avatarUrl} size="large" />
        <div className="flex min-w-0 flex-col gap-tight">
          <h2 className="truncate font-display text-heading font-semibold">{user.name}</h2>
          <p className="truncate text-muted">{user.email}</p>
          {user.isAdmin ? (
            <span>
              <Badge tone="action">{t("account.administrator")}</Badge>
            </span>
          ) : null}
          <div className="mt-near flex flex-wrap gap-near">
            <Button onClick={() => picker.current?.click()}>
              {user.avatarUrl ? t("account.changePhoto") : t("account.uploadPhoto")}
            </Button>
            {user.avatarUrl ? (
              <Button onClick={onRemovePhoto}>{t("account.removePhoto")}</Button>
            ) : null}
            <input
              ref={picker}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label={t("account.profilePhoto")}
              onChange={choose}
              hidden
            />
          </div>
        </div>
      </div>
      <NameForm key={user.name} current={user.name} onSave={onSave} />
    </section>
  );
};
