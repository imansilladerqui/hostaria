import { SelectField, TextField } from "@hostaria/design-system";
import { type ReactNode, useState } from "react";
import { useT } from "@/lib/i18n";
import { METHODS } from "./desk";

/** How it was paid, and the ticket that proves it: a card payment cannot be noted without one. */
export const PaymentFields = ({ children }: { children: ReactNode }) => {
  const t = useT();
  const [method, setMethod] = useState("cash");
  const card = method === "card";
  return (
    <>
      <SelectField
        label={t("bookings.paidWith")}
        name="method"
        value={method}
        onChange={(event) => setMethod(event.target.value)}
      >
        {Object.entries(METHODS).map(([value, label]) => (
          <option key={value} value={value}>
            {t(label)}
          </option>
        ))}
      </SelectField>
      {children}
      <TextField
        label={card ? t("bookings.ticketNumber") : t("bookings.receiptNumberOptional")}
        name="reference"
        autoComplete="off"
        spellCheck={false}
        maxLength={60}
        required={card}
      />
    </>
  );
};
