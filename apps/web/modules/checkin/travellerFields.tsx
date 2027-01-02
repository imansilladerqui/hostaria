import { SelectField, TextField } from "@hostaria/design-system";
import { useT } from "@/lib/i18n";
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
  const t = useT();
  const [firstName = "", ...rest] = booker?.name.split(" ") ?? [];
  const field = (name: string) => ({ name: `${prefix}.${name}` });
  const kept = saved?.documentEnding;
  return (
    <div className="grid items-start gap-group sm:grid-cols-2">
      <input type="hidden" {...field("id")} value={saved?.id ?? ""} />
      <TextField
        {...field("firstName")}
        label={t("checkin.firstName")}
        required
        maxLength={80}
        autoComplete={lead ? "given-name" : "off"}
        defaultValue={saved?.firstName ?? firstName}
      />
      <TextField
        {...field("lastName")}
        label={t("checkin.surname")}
        required
        maxLength={80}
        autoComplete={lead ? "family-name" : "off"}
        defaultValue={saved?.lastName ?? rest.join(" ")}
      />
      <TextField
        {...field("secondLastName")}
        label={t("checkin.secondSurnameIfAny")}
        maxLength={80}
        autoComplete="off"
        defaultValue={saved?.secondLastName ?? ""}
      />
      <SelectField {...field("sex")} label={t("checkin.sex")} defaultValue={saved?.sex ?? "female"}>
        <option value="female">{t("checkin.female")}</option>
        <option value="male">{t("checkin.male")}</option>
        <option value="other">{t("checkin.other")}</option>
      </SelectField>
      <TextField
        {...field("birthDate")}
        label={t("checkin.dateOfBirth")}
        type="date"
        required
        autoComplete={lead ? "bday" : "off"}
        defaultValue={saved?.birthDate ?? ""}
      />
      <TextField
        {...field("nationality")}
        label={t("checkin.nationality")}
        required
        maxLength={60}
        autoComplete="off"
        defaultValue={saved?.nationality ?? ""}
      />
      <SelectField
        {...field("documentType")}
        label={t("checkin.document")}
        defaultValue={saved ? (saved.documentType ?? "") : "dni"}
      >
        <option value="dni">{t("checkin.dni")}</option>
        <option value="passport">{t("checkin.passport")}</option>
        <option value="tie">{t("checkin.tie")}</option>
        <option value="">{t("checkin.noneUnder14")}</option>
      </SelectField>
      <TextField
        {...field("documentNumber")}
        label={kept ? t("checkin.numberSavedEndsIn", { kept }) : t("checkin.documentNumber")}
        maxLength={20}
        autoComplete="off"
        spellCheck={false}
      />
      <TextField
        {...field("documentSupport")}
        label={
          saved?.hasSupport ? t("checkin.supportNumberSaved") : t("checkin.supportNumberDniAndTie")
        }
        maxLength={20}
        autoComplete="off"
        spellCheck={false}
      />
      <TextField
        {...field("address")}
        label={t("checkin.homeAddress")}
        required
        maxLength={160}
        autoComplete={lead ? "street-address" : "off"}
        defaultValue={saved?.address ?? ""}
      />
      <TextField
        {...field("city")}
        label={t("checkin.city")}
        required
        maxLength={80}
        autoComplete={lead ? "address-level2" : "off"}
        defaultValue={saved?.city ?? ""}
      />
      <TextField
        {...field("postcode")}
        label={t("checkin.postcode")}
        required
        maxLength={12}
        autoComplete={lead ? "postal-code" : "off"}
        defaultValue={saved?.postcode ?? ""}
      />
      <TextField
        {...field("country")}
        label={t("checkin.countryOfResidence")}
        required
        maxLength={60}
        autoComplete={lead ? "country-name" : "off"}
        defaultValue={saved?.country ?? ""}
      />
      <TextField
        {...field("phone")}
        label={lead ? t("checkin.phone") : t("checkin.phoneOptional")}
        type="tel"
        required={lead}
        maxLength={40}
        autoComplete={lead ? "tel" : "off"}
        defaultValue={saved?.phone ?? ""}
      />
      <TextField
        {...field("email")}
        label={lead ? t("checkin.email") : t("checkin.emailOptional")}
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
          label={t("checkin.relationshipToTraveller1If")}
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
