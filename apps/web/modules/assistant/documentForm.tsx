"use client";

import { Button, Switch, TextArea, TextField } from "@hostaria/design-system";
import { type FormEvent, useState } from "react";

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
  const [forGuests, setForGuests] = useState(document?.forGuests ?? false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit({ ...Object.fromEntries(new FormData(event.currentTarget)), forGuests });
  };
  return (
    <form className="grid gap-group" onSubmit={submit}>
      <TextField
        label="Title"
        name="title"
        defaultValue={document?.title}
        minLength={2}
        maxLength={120}
        required
        autoComplete="off"
      />
      <TextArea
        label="Content"
        name="content"
        defaultValue={document?.content}
        maxLength={20000}
        rows={10}
        required
      />
      <div className="flex items-center justify-between gap-item">
        <span>
          Guests can read it
          <span className="block text-small text-muted">In the online check-in chat.</span>
        </span>
        <Switch checked={forGuests} label="Guests can read it" onChange={setForGuests} />
      </div>
      <Button type="submit" variant="primary" busy={busy} className="justify-self-end">
        Save document
      </Button>
    </form>
  );
};
