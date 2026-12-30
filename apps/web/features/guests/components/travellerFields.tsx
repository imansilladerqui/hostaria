import { DOCUMENT_TYPES, SEXES } from "@hostaria/shared";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { FieldErrors } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import type { TravellerField, TravellerValues } from "../travellerForm";

/** Capa 3 · los datos de una persona: los mismos en el check-in y al editar su ficha. */
export const TravellerFields = ({
  values,
  errors,
  onChange,
  isRequired = () => false,
}: {
  values: TravellerValues;
  errors: FieldErrors<TravellerField>;
  onChange: (field: TravellerField, value: string) => void;
  /** Qué campos llevan asterisco. Al editar una ficha, ninguno: puede quedar a medias. */
  isRequired?: (field: TravellerField) => boolean;
}) => {
  const { t } = useTranslation();
  const text = (field: TravellerField, label: string, props: object = {}) => (
    <Field label={label} error={errors[field]} required={isRequired(field)}>
      <Input
        value={values[field]}
        onChange={(event) => onChange(field, event.target.value)}
        {...props}
      />
    </Field>
  );
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        {text("firstName", t("checkIn.firstName"))}
        {text("lastName1", t("checkIn.lastName1"))}
        {text("lastName2", t("checkIn.lastName2"))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {text("birthDate", t("checkIn.birthDate"), { type: "date" })}
        <Field label={t("checkIn.sex")} error={errors.sex} required={isRequired("sex")}>
          <Select value={values.sex} onChange={(event) => onChange("sex", event.target.value)}>
            <option value="">—</option>
            {SEXES.map((sex) => (
              <option key={sex} value={sex}>
                {t(`sex.${sex}`)}
              </option>
            ))}
          </Select>
        </Field>
        {text("nationality", t("checkIn.nationality"), { maxLength: 3 })}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label={t("checkIn.documentType")}
          error={errors.documentType}
          required={isRequired("documentType")}
        >
          <Select
            value={values.documentType}
            onChange={(event) => onChange("documentType", event.target.value)}
          >
            <option value="">{t("checkIn.noDocument")}</option>
            {DOCUMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`document.${type}`)}
              </option>
            ))}
          </Select>
        </Field>
        {text("documentNumber", t("checkIn.documentNumber"), {
          disabled: !values.documentType,
        })}
        {text("documentSupport", t("checkIn.documentSupport"))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {text("address", t("checkIn.address"))}
        {text("city", t("checkIn.city"))}
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {text("postalCode", t("checkIn.postalCode"))}
        {text("country", t("checkIn.country"), { maxLength: 3 })}
        {text("email", t("common.email"), { type: "email" })}
        {text("phone", t("common.phone"), { type: "tel" })}
      </div>
    </>
  );
};
