"use client";

import type { LandingCopy, LandingLocale } from "../landingTypes";
import { useAccessRequestForm } from "../useAccessRequestForm";

/** Capa 3 · «Pide tu alta». Solo pinta: lo que decide vive en useAccessRequestForm. */
export const AccessRequestForm = ({
  copy,
  locale,
}: {
  copy: LandingCopy["form"];
  locale: LandingLocale;
}) => {
  const form = useAccessRequestForm(copy, locale);
  const listen = { onFocus: form.listen, onBlur: form.stopListening };
  // La aparición al hacer scroll (.reveal → .in) la pone landingEffects por su cuenta, así que va
  // en un envoltorio que React no toca: si fuera en el form, al cambiar a «enviado» React
  // reescribiría su clase, borraría el .in y la tarjeta se desvanecería.
  return (
    <div className="reveal">
      <form className={form.sent ? "request is-sent" : "request"} onSubmit={form.submit} noValidate>
        <div className="fields">
          <div className="greet">
            <div
              className={form.listening ? "orb listening" : "orb"}
              id="formOrb"
              style={{ "--s": "44px" } as React.CSSProperties}
              aria-hidden="true"
            >
              <div className="body" />
              <div className="face">
                <i className="eye" />
                <i className="eye" />
              </div>
            </div>
            <p aria-live="polite">{form.greet}</p>
          </div>
          <div className="two">
            <div className="field">
              <label htmlFor="ar-name">{copy.name}</label>
              <input
                id="ar-name"
                name="name"
                autoComplete="name"
                maxLength={120}
                onChange={(event) => form.onName(event.target.value)}
                {...listen}
              />
            </div>
            <div className="field">
              <label htmlFor="ar-hotel">{copy.hotel}</label>
              <input
                id="ar-hotel"
                name="hotelName"
                autoComplete="organization"
                maxLength={120}
                onChange={(event) => form.onHotel(event.target.value)}
                {...listen}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="ar-email">{copy.email}</label>
            <input
              id="ar-email"
              name="email"
              type="email"
              spellCheck={false}
              autoComplete="email"
              onChange={form.clearError}
              {...listen}
            />
          </div>
          <div className="two">
            <div className="field">
              <label htmlFor="ar-rooms">{copy.rooms}</label>
              <select id="ar-rooms" name="rooms" defaultValue="11-30">
                {form.rooms.map((room) => (
                  <option key={room.value} value={room.value}>
                    {room.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ar-town">{copy.town}</label>
              <input
                id="ar-town"
                name="town"
                autoComplete="address-level2"
                maxLength={120}
                onChange={form.clearError}
                {...listen}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="ar-website">{copy.website}</label>
            <input id="ar-website" name="website" type="url" autoComplete="url" {...listen} />
          </div>
          {/* Trampa para bots: oculta a las personas, un bot la rellena. */}
          <div className="trap" aria-hidden="true">
            <label htmlFor="ar-nickname">Nickname</label>
            <input id="ar-nickname" name="nickname" tabIndex={-1} autoComplete="off" />
          </div>
          <label className="consent">
            <input type="checkbox" name="consent" onChange={form.clearError} />
            <span>{copy.consent}</span>
          </label>
          {/* Turnstile: invisible salvo que dude; entonces pide un clic aquí. */}
          <div className="human" ref={form.humanRef} />
          <div className="err" aria-live="polite">
            {form.error}
          </div>
          <button
            className="btn btn-primary"
            style={{ width: "100%", justifyContent: "center" }}
            type="submit"
            disabled={form.sending}
          >
            {form.sending ? copy.sending : copy.submit}
          </button>
        </div>
        <div className="sent" aria-live="polite">
          <div
            className="orb happy"
            style={{ "--s": "80px", margin: "0 auto 18px" } as React.CSSProperties}
            aria-hidden="true"
          >
            <div className="body" />
            <div className="face">
              <i className="eye" />
              <i className="eye" />
            </div>
          </div>
          <h3 style={{ fontSize: 24 }}>{copy.sentTitle}</h3>
          <p style={{ color: "var(--muted)", margin: "8px 0 0" }}>{copy.sentText}</p>
        </div>
      </form>
    </div>
  );
};
