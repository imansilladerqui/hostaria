"use client";

import { Button, Switch, TextArea, TextField } from "@hostaria/design-system";
import { type FormEvent, useState } from "react";
import { useT } from "@/lib/i18n";

export type HotelDocument = {
  id: string;
  title: string;
  content: string;
  forGuests: boolean;
};

export const DocumentForm = ({
  document,
  busy,
  onSubmit,
}: {
  document?: HotelDocument;
  busy: boolean;
  onSubmit: (fields: Record<string, unknown>) => void;
}) => {
  const t = useT();
  const [forGuests, setForGuests] = useState(document?.forGuests ?? false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit({ ...Object.fromEntries(new FormData(event.currentTarget)), forGuests });
  };
  return (
    <form className="grid gap-group" onSubmit={submit}>
      <TextField
        label={t("assistant.title")}
        name="title"
        defaultValue={document?.title}
        minLength={2}
        maxLength={120}
        required
        autoComplete="off"
      />
      <TextArea
        label={t("assistant.content")}
        name="content"
        defaultValue={document?.content}
        maxLength={20000}
        rows={10}
        required
      />
      <div className="flex items-center justify-between gap-item">
        <span>
          {t("assistant.guestsCanReadIt")}
          <span className="block text-small text-muted">{t("assistant.inTheOnlineCheckIn")}</span>
        </span>
        <Switch
          checked={forGuests}
          label={t("assistant.guestsCanReadIt")}
          onChange={setForGuests}
        />
      </div>
      <Button type="submit" variant="primary" busy={busy} className="justify-self-end">
        {t("assistant.saveDocument")}
      </Button>
    </form>
  );
};
