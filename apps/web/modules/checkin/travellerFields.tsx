import { SelectField, TextField } from "@hostaria/design-system";
import type { SavedTraveller } from "./guestApi";

/** As many as share a room: the same limit as the server's. */
export const MAX_TRAVELLERS = 8;

/** One traveller's part of the form. Field names carry `prefix`, so several fit in one form. */
export const TravellerFields = ({
  prefix,
  saved,
  lead,
  booker,
}: {
  prefix: string;
  saved?: SavedTraveller;
  /** The first one: who booked. */
  lead: boolean;
  booker?: { name: string; email: string | null };
}) => {
  const [firstName = "", ...rest] = booker?.name.split(" ") ?? [];
  const field = (name: string) => ({ name: `${prefix}.${name}` });
  const kept = saved?.documentEnding;
  return (
    <div className="grid items-start gap-group sm:grid-cols-2">
      <input type="hidden" {...field("id")} value={saved?.id ?? ""} />
      <TextField
        {...field("firstName")}
        label="First name"
        required
        maxLength={80}
        autoComplete={lead ? "given-name" : "off"}
        defaultValue={saved?.firstName ?? firstName}
      />
      <TextField
        {...field("lastName")}
        label="Surname"
        required
        maxLength={80}
        autoComplete={lead ? "family-name" : "off"}
        defaultValue={saved?.lastName ?? rest.join(" ")}
      />
      <TextField
        {...field("secondLastName")}
        label="Second surname, if any"
        maxLength={80}
        autoComplete="off"
        defaultValue={saved?.secondLastName ?? ""}
      />
      <SelectField {...field("sex")} label="Sex" defaultValue={saved?.sex ?? "female"}>
        <option value="female">Female</option>
        <option value="male">Male</option>
        <option value="other">Other</option>
      </SelectField>
      <TextField
        {...field("birthDate")}
        label="Date of birth"
        type="date"
        required
        autoComplete={lead ? "bday" : "off"}
        defaultValue={saved?.birthDate ?? ""}
      />
      <TextField
        {...field("nationality")}
        label="Nationality"
        required
        maxLength={60}
        autoComplete="off"
        defaultValue={saved?.nationality ?? ""}
      />
      <SelectField
        {...field("documentType")}
        label="Document"
        defaultValue={saved ? (saved.documentType ?? "") : "dni"}
      >
        <option value="dni">DNI</option>
        <option value="passport">Passport</option>
        <option value="tie">TIE</option>
        <option value="">None (under 14)</option>
      </SelectField>
      <TextField
        {...field("documentNumber")}
        label={kept ? `Number: saved, ends in ${kept}` : "Document number"}
        maxLength={20}
        autoComplete="off"
        spellCheck={false}
      />
      <TextField
        {...field("documentSupport")}
        label={saved?.hasSupport ? "Support number: saved" : "Support number (DNI and TIE)"}
        maxLength={20}
        autoComplete="off"
        spellCheck={false}
      />
      <TextField
        {...field("address")}
        label="Home address"
        required
        maxLength={160}
        autoComplete={lead ? "street-address" : "off"}
        defaultValue={saved?.address ?? ""}
      />
      <TextField
        {...field("city")}
        label="City"
        required
        maxLength={80}
        autoComplete={lead ? "address-level2" : "off"}
        defaultValue={saved?.city ?? ""}
      />
      <TextField
        {...field("postcode")}
        label="Postcode"
        required
        maxLength={12}
        autoComplete={lead ? "postal-code" : "off"}
        defaultValue={saved?.postcode ?? ""}
      />
      <TextField
        {...field("country")}
        label="Country of residence"
        required
        maxLength={60}
        autoComplete={lead ? "country-name" : "off"}
        defaultValue={saved?.country ?? ""}
      />
      <TextField
        {...field("phone")}
        label={lead ? "Phone" : "Phone, optional"}
        type="tel"
        required={lead}
        maxLength={40}
        autoComplete={lead ? "tel" : "off"}
        defaultValue={saved?.phone ?? ""}
      />
      <TextField
        {...field("email")}
        label={lead ? "Email" : "Email, optional"}
        type="email"
        required={lead}
        maxLength={254}
        autoComplete={lead ? "email" : "off"}
        spellCheck={false}
        defaultValue={saved?.email ?? booker?.email ?? ""}
      />
      {lead ? null : (
        <TextField
          {...field("kinship")}
          label="Relationship to traveller 1 (if anyone is under 18)"
          maxLength={40}
          autoComplete="off"
          defaultValue={saved?.kinship ?? ""}
        />
      )}
    </div>
  );
};

const NAMES = [
  "firstName",
  "lastName",
  "secondLastName",
  "sex",
  "birthDate",
  "nationality",
  "documentType",
  "documentNumber",
  "documentSupport",
  "address",
  "city",
  "postcode",
  "country",
  "phone",
  "email",
  "kinship",
] as const;

/** What the form holds about one traveller, as the API takes it: empty means nothing. */
export const readTraveller = (form: FormData, prefix: string) => {
  const value = (name: string) => String(form.get(`${prefix}.${name}`) ?? "").trim() || null;
  const id = value("id");
  return {
    ...(id ? { id } : {}),
    ...Object.fromEntries(NAMES.map((name) => [name, value(name)])),
  };
};
