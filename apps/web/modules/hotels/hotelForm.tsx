"use client";

import { Button, TextField } from "@hostaria/design-system";
import { type FormEvent, useId } from "react";

export type HotelFields = { name: string; city: string; timezone: string; currency: string };

const DEFAULTS: HotelFields = { name: "", city: "", timezone: "Europe/Madrid", currency: "EUR" };

/** A native list, dressed like the text fields next to it. */
export const SelectField = ({
  label,
  name,
  options,
  defaultValue,
}: {
  label: string;
  name: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
}) => {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-subtle">
        {label}
      </label>
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        className="h-11 w-full rounded-control border border-line-strong bg-surface px-3 text-ink"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
};

/** What the server knows of a list, plus the current value in case it is not in it. */
const values = (kind: "timeZone" | "currency", current: string) =>
  [...new Set([...Intl.supportedValuesOf(kind), current])]
    .sort()
    .map((value) => ({ value, label: value }));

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
    <form onSubmit={send} className="flex flex-col gap-4">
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
      <SelectField
        label="Time zone"
        name="timezone"
        defaultValue={hotel.timezone}
        options={values("timeZone", hotel.timezone)}
      />
      <SelectField
        label="Currency"
        name="currency"
        defaultValue={hotel.currency}
        options={values("currency", hotel.currency)}
      />
      <Button type="submit" variant="primary" disabled={busy}>
        {submit}
      </Button>
    </form>
  );
};
