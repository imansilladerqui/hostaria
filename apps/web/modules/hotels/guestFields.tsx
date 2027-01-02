import { TextField } from "@hostaria/design-system";
import { useT } from "@/lib/i18n";
import { type Guest, orNothing } from "./desk";

const FIELDS = [
  { name: "name", label: "guests.name", maxLength: 120 },
  { name: "email", label: "guests.email", type: "email", maxLength: 254 },
  { name: "phone", label: "guests.phone", type: "tel", maxLength: 40 },
  { name: "country", label: "guests.country", maxLength: 60 },
  { name: "document", label: "guests.passportOrId", maxLength: 40 },
] as const;

/** A guest's details. Only the name is needed to add one; at check-in, all of them are. */
export const GuestFields = ({ guest, allNeeded }: { guest?: Guest; allNeeded?: boolean }) => {
  const t = useT();
  return FIELDS.map((field) => {
    const needed = allNeeded || field.name === "name";
    return (
      <TextField
        key={field.name}
        {...field}
        label={needed ? t(field.label) : t("guests.optional", { label: t(field.label) })}
        required={needed}
        autoComplete="off"
        spellCheck={false}
        defaultValue={guest?.[field.name] ?? ""}
      />
    );
  });
};

export const toGuest = (fields: Record<string, FormDataEntryValue>) => ({
  name: fields.name,
  email: orNothing(fields.email),
  phone: orNothing(fields.phone),
  country: orNothing(fields.country),
  document: orNothing(fields.document),
});
