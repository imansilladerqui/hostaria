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
    <form onSubmit={send} className="grid items-start gap-4 sm:grid-cols-2">
      {children}
      <Button
        type="submit"
        variant="primary"
        disabled={busy}
        className="mt-3 justify-self-end sm:col-span-2"
      >
        {submit}
      </Button>
    </form>
  );
};
