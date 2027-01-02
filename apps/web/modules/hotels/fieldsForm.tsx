"use client";

import { Button } from "@hostaria/design-system";
import type { FormEvent, ReactNode } from "react";

/** A modal form in two columns, with its button at the bottom right. */
export const FieldsForm = ({
  submit,
  busy,
  onSubmit,
  children,
}: {
  submit: string;
  busy: boolean;
  onSubmit: (fields: Record<string, FormDataEntryValue>) => void;
  children: ReactNode;
}) => {
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(Object.fromEntries(new FormData(event.currentTarget)));
  };
  return (
    <form onSubmit={send} className="grid items-start gap-group sm:grid-cols-2">
      {children}
      {/* In a modal taller than the screen, the button stays in view with its space under it. */}
      <div className="flex justify-end pt-item sm:col-span-2 [dialog_&]:sticky [dialog_&]:bottom-0 [dialog_&]:-mb-5 [dialog_&]:bg-surface [dialog_&]:pb-section">
        <Button type="submit" variant="primary" busy={busy}>
          {submit}
        </Button>
      </div>
    </form>
  );
};
