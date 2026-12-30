"use client";

import { useState } from "react";
import type { LandingCopy } from "../landingTypes";

const Check = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
    <path d="M5 12l5 5L20 7" />
  </svg>
);

/**
 * El check-in online, para probarlo: el visitante hace de huésped y luego de recepción. Es una
 * demostración con datos inventados: no manda nada a ningún sitio.
 */
export const CheckinDemo = ({ copy: c }: { copy: LandingCopy["checkin"] }) => {
  /** 0: rellena el huésped · 1: comprueba recepción · 2: documento comprobado. */
  const [step, setStep] = useState(0);
  return (
    <div className="ci">
      <div className="ci-flow">
        <article className="ci-phone" data-state={step === 0 ? "now" : "done"}>
          <h3>{c.guest.title}</h3>
          <p className="ci-hello">{c.guest.hello}</p>
          <dl>
            {c.guest.fields.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {step === 0 ? (
            <button type="button" className="btn btn-primary" onClick={() => setStep(1)}>
              {c.guest.action}
            </button>
          ) : (
            <p className="ci-done">
              <Check />
              {c.guest.done}
            </p>
          )}
        </article>

        <article
          className="ci-desk"
          data-state={step === 0 ? "wait" : step === 1 ? "now" : "done"}
          aria-live="polite"
        >
          <h3>{c.desk.title}</h3>
          <p>{step === 0 ? c.desk.waiting : c.desk.text}</p>
          {step === 1 && (
            <button type="button" className="btn btn-primary" onClick={() => setStep(2)}>
              {c.desk.action}
            </button>
          )}
          {step === 2 && (
            <p className="ci-done">
              <Check />
              {c.desk.done}
            </p>
          )}
        </article>
      </div>
      <div className="ci-foot">
        {step === 2 && (
          <button type="button" className="ci-again" onClick={() => setStep(0)}>
            {c.again}
          </button>
        )}
      </div>
    </div>
  );
};
