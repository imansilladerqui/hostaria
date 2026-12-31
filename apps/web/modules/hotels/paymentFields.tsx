import { SelectField, TextField } from "@hostaria/design-system";
import { type ReactNode, useState } from "react";
import { METHODS } from "./desk";

/** How it was paid, and the ticket that proves it: a card payment cannot be noted without one. */
export const PaymentFields = ({ children }: { children: ReactNode }) => {
  const [method, setMethod] = useState("cash");
  const card = method === "card";
  return (
    <>
      <SelectField
        label="Paid with"
        name="method"
        value={method}
        onChange={(event) => setMethod(event.target.value)}
      >
        {Object.entries(METHODS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      {children}
      <TextField
        label={card ? "Ticket number" : "Receipt number, optional"}
        name="reference"
        autoComplete="off"
        spellCheck={false}
        maxLength={60}
        required={card}
      />
    </>
  );
};
