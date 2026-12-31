import { TextField } from "@hostaria/design-system";
import { type Guest, orNothing } from "./desk";

const FIELDS = [
  { name: "name", label: "Name", maxLength: 120 },
  { name: "email", label: "Email", type: "email", maxLength: 254 },
  { name: "phone", label: "Phone", type: "tel", maxLength: 40 },
  { name: "country", label: "Country", maxLength: 60 },
  { name: "document", label: "Passport or ID", maxLength: 40 },
] as const;

/** A guest's details. Only the name is needed to add one; at check-in, all of them are. */
export const GuestFields = ({ guest, allNeeded }: { guest?: Guest; allNeeded?: boolean }) =>
  FIELDS.map((field) => {
    const needed = allNeeded || field.name === "name";
    return (
      <TextField
        key={field.name}
        {...field}
        label={needed ? field.label : `${field.label}, optional`}
        required={needed}
        autoComplete="off"
        spellCheck={false}
        defaultValue={guest?.[field.name] ?? ""}
      />
    );
  });

export const toGuest = (fields: Record<string, FormDataEntryValue>) => ({
  name: fields.name,
  email: orNothing(fields.email),
  phone: orNothing(fields.phone),
  country: orNothing(fields.country),
  document: orNothing(fields.document),
});
