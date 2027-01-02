"use client";

import { Button, SelectField, TextField } from "@hostaria/design-system";
import type { FormEvent } from "react";

export type HotelFields = { name: string; city: string; timezone: string; currency: string };

const DEFAULTS: HotelFields = { name: "", city: "", timezone: "Europe/Madrid", currency: "EUR" };

/** What the server knows of a list, plus the current value in case it is not in it. */
const options = (kind: "timeZone" | "currency", current: string) =>
  [...new Set([...Intl.supportedValuesOf(kind), current])].sort().map((value) => (
    <option key={value} value={value}>
      {value}
    </option>
  ));

export const HotelForm = ({
  hotel = DEFAULTS,
  submit,
  busy,
  onSubmit,
}: {
  hotel?: HotelFields;
  submit: string;
  busy: boolean;
  onSubmit: (hotel: Record<string, FormDataEntryValue>, form: HTMLFormElement) => void;
}) => {
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(Object.fromEntries(new FormData(event.currentTarget)), event.currentTarget);
  };
  return (
    <form onSubmit={send} className="grid items-start gap-group sm:grid-cols-2">
      <TextField
        label="Hotel name"
        name="name"
        autoComplete="off"
        defaultValue={hotel.name}
        minLength={2}
        maxLength={120}
        required
      />
      <TextField
        label="City"
        name="city"
        autoComplete="off"
        defaultValue={hotel.city}
        minLength={2}
        maxLength={120}
        required
      />
      <SelectField label="Time zone" name="timezone" defaultValue={hotel.timezone}>
        {options("timeZone", hotel.timezone)}
      </SelectField>
      <SelectField label="Currency" name="currency" defaultValue={hotel.currency}>
        {options("currency", hotel.currency)}
      </SelectField>
      <Button
        type="submit"
        variant="primary"
        busy={busy}
        className="mt-item justify-self-end sm:col-span-2"
      >
        {submit}
      </Button>
    </form>
  );
};
