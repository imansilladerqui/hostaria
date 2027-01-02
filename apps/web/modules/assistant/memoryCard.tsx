"use client";

import { Button, Panel, TextArea } from "@hostaria/design-system";
import { type FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { problem, success } from "@/lib/notice";

export type Memory = { id: string; note: string };

/** What the assistant would remember: the person reads it, may change it, and decides. */
export const MemoryCard = ({
  hotelId,
  note,
  onKept,
  onDone,
}: {
  hotelId: string;
  note: string;
  onKept: (memory: Memory) => void;
  onDone: () => void;
}) => {
  const [busy, setBusy] = useState(false);
  const path = `hotels/${encodeURIComponent(hotelId)}/assistant/memories`;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      onKept(await api<Memory>(path, "POST", fields));
      success("Remembered");
      onDone();
    } catch (cause) {
      problem(cause);
      setBusy(false);
    }
  };

  return (
    <div className="animate-rise">
      <Panel title="Remember this?" description="Only for you, in this hotel.">
        <form onSubmit={submit} className="grid gap-group">
          <TextArea
            label="Note"
            name="note"
            defaultValue={note}
            minLength={3}
            maxLength={300}
            rows={3}
            required
          />
          <div className="flex justify-end gap-near">
            <Button onClick={onDone}>Discard</Button>
            <Button type="submit" variant="primary" busy={busy}>
              Remember
            </Button>
          </div>
        </form>
      </Panel>
    </div>
  );
};
