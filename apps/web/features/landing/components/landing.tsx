import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Logo } from "@/components/brand";
import { rich } from "@/lib/rich";
import type { LandingCopy, LandingLocale } from "../landingTypes";
import { AccessRequestForm } from "./accessRequestForm";
import { CheckinDemo } from "./checkinDemo";
import { LandingEffects } from "./landingEffects";
import { LandingLanguage } from "./landingLanguage";
import { PriceCalculator } from "./priceCalculator";
import "../landing.css";

/** Una variable CSS en `style`: React no conoce `--d`, así que se le dice el tipo. */
const vars = (values: Record<string, string>) => values as CSSProperties;

const Orb = ({ id, size, className }: { id?: string; size?: string; className?: string }) => (
  <div
    id={id}
    className={["orb", className].filter(Boolean).join(" ")}
    style={size ? vars({ "--s": size }) : undefined}
    aria-hidden="true"
  >
    <div className="body" />
    <div className="face">
      <i className="eye" />
      <i className="eye" />
    </div>
  </div>
);

const Brand = () => (
  <>
    <Logo size={30} className="mark" />
    <b translate="no">
      hostar<span>.ia</span>
    </b>
  </>
);

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    {children}
  </svg>
);

/**
 * La landing: castellano en / y inglés en /en. Se pinta en el servidor, ya traducida, para
 * que Google lea cada idioma en su URL (con hreflang en los metadatos). Lo que se mueve
 * (la conversación, los capítulos, los contadores) lo enciende <LandingEffects />, y el
 * formulario «Pide tu alta» es el único trozo que habla con la API.
 */
export const Landing = ({ locale, copy: c }: { locale: LandingLocale; copy: LandingCopy }) => {
  return (
    <div className="landing" lang={locale}>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs>
          <linearGradient id="gline" x1="0" x2="1">
            <stop offset="0" stopColor="#6fd3ff" />
            <stop offset=".5" stopColor="#3b4cca" />
            <stop offset="1" stopColor="#c58cf2" />
          </linearGradient>
        </defs>
      </svg>

      <a className="skip" href="#contenido">
        {c.nav.skip}
      </a>

      <header id="top">
        <div className="nav">
          <a className="logo" href="#top">
            <Brand />
          </a>
          <nav className="nav-links" aria-label={c.nav.sections}>
            <a href="#reservas">{c.nav.booking}</a>
            <a href="#checkin">{c.nav.checkin}</a>
            <a href="#historia">{c.nav.product}</a>
            <a href="#precio">{c.nav.price}</a>
            <a href="#preguntas">{c.nav.faq}</a>
          </nav>
          <div className="nav-cta">
            <LandingLanguage locale={locale} label={c.nav.language} />
            <Link className="enter" href="/login">
              {c.nav.login}
            </Link>
            <a className="btn btn-primary btn-sm" href="#alta">
              {c.nav.request}
            </a>
          </div>
        </div>
      </header>

      <main id="contenido" tabIndex={-1}>
        <section className="dark spot hero">
          <div className="aurora" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <div className="stars" aria-hidden="true" />
          <div className="wrap hero-inner">
            <span className="badge">{rich(c.hero.badge, "b")}</span>
            <h1 aria-label={`${c.hero.title1} ${c.hero.title2}`}>
              <span className="line">
                <span style={{ animationDelay: ".1s" }}>{c.hero.title1}</span>
              </span>
              <span className="line">
                <span className="aurora-text" style={{ animationDelay: ".25s" }}>
                  {c.hero.title2}
                </span>
              </span>
            </h1>
            <p className="lead">{c.hero.lead}</p>

            <div className="stage">
              <div className="orb" id="orb" aria-hidden="true">
                <i className="ring" />
                <i className="ring" />
                <div className="body" />
                <div className="face">
                  <i className="eye" />
                  <i className="eye" />
                </div>
              </div>
              <div className="chat">
                <div className="thread" id="thread" aria-live="polite" />
                <div className="att-chip" id="attChip">
                  <span className="xls" style={{ width: 20, height: 20, fontSize: 9 }}>
                    XLS
                  </span>
                  <span id="attName">{c.hero.file}</span>
                </div>
                <form className="composer" id="composer" autoComplete="off">
                  <button
                    type="button"
                    className="icon-btn"
                    id="attach"
                    aria-label={c.hero.attach}
                    title={c.hero.attachTitle}
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M21 11.5l-8.6 8.6a5.5 5.5 0 01-7.8-7.8l9.2-9.2a3.7 3.7 0 015.2 5.2l-9.2 9.2a1.8 1.8 0 01-2.6-2.6l8.5-8.5" />
                    </svg>
                  </button>
                  <label htmlFor="ask" className="trap">
                    {c.hero.ask}
                  </label>
                  <input id="ask" name="ask" placeholder={c.hero.askPlaceholder} maxLength={160} />
                  <button type="submit" className="icon-btn send" aria-label={c.hero.send}>
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12h14M13 6l6 6-6 6" />
                    </svg>
                  </button>
                </form>
                <div className="composer-foot">
                  <span>{c.hero.demoNote}</span>
                </div>
              </div>
              <div className="suggest" id="suggest">
                {c.hero.suggestions.map((text, index) => (
                  <button key={text} type="button" data-s={index}>
                    {text}
                  </button>
                ))}
              </div>
            </div>
            <div className="scroll-hint" aria-hidden="true">
              <i />
              {c.hero.scrollHint}
            </div>
          </div>
        </section>

        <section className="block light" id="como">
          <div className="wrap">
            <div className="head">
              <h2>{c.how.title}</h2>
            </div>
            <ul className="how">
              {c.how.items.map(([title, text]) => (
                <li key={title}>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Booking copy={c.book} />

        <section className="block light" id="jornada">
          <div className="wrap">
            <div className="head">
              <h2>{c.day.title}</h2>
              <p>{c.day.lead}</p>
            </div>
            <table className="day">
              <thead>
                <tr>
                  <th scope="col">{c.day.time}</th>
                  <th scope="col">{c.day.before}</th>
                  <th scope="col">{c.day.after}</th>
                </tr>
              </thead>
              <tbody>
                {c.day.rows.map((row) => (
                  <tr key={row.time}>
                    <th scope="row">{row.time}</th>
                    <td data-label={c.day.before}>{row.before}</td>
                    <td data-label={c.day.after}>
                      <span className="tick" aria-hidden="true">
                        ✓
                      </span>
                      {row.after}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="block light checkin" id="checkin">
          <div className="wrap">
            <div className="head">
              <h2>{c.checkin.title}</h2>
              <p>{c.checkin.lead}</p>
            </div>
            <CheckinDemo copy={c.checkin} />
          </div>
        </section>

        <section className="dark spot manifesto" id="ia-first">
          <div className="wrap">
            <p className="big" id="manifesto">
              {c.manifesto.text}
            </p>
          </div>
        </section>

        <section className="story" id="historia">
          <div className="wrap story-sticky">
            <div className="chapters">
              <div className="rail" id="rail">
                {c.story.chapters.map((chapter) => (
                  <i key={chapter.num}>
                    <b />
                  </i>
                ))}
              </div>
              {c.story.chapters.map((chapter, index) => (
                <div key={chapter.num} className={index === 0 ? "chapter on" : "chapter"}>
                  <span className="num">{chapter.num}</span>
                  <h2>{chapter.title}</h2>
                  <p>{chapter.text}</p>
                </div>
              ))}
            </div>
            <StoryWindow copy={c} />
          </div>
        </section>

        <Product copy={c} />

        <section
          className="block light"
          id="como"
          style={{
            background: "#fff",
            borderTop: "1px solid var(--line)",
            borderBottom: "1px solid var(--line)",
          }}
        >
          <div className="wrap">
            <div className="head reveal center">
              <h2>{c.steps.title}</h2>
              <p>{c.steps.lead}</p>
            </div>
            <div className="steps" id="steps">
              <svg
                className="line"
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  id="line"
                  d="M0 2 H100"
                  pathLength={1}
                  strokeDasharray="1"
                  strokeDashoffset="1"
                />
              </svg>
              {c.steps.items.map(([title, text, time], index) => (
                <div key={title} className="step">
                  <div className="dot">{index + 1}</div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                  <small>{time}</small>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="block light" id="precio">
          <div className="wrap">
            <div className="head">
              <h2>{c.price.title}</h2>
              <p>{c.price.text}</p>
            </div>
            <div className="price">
              <PriceCalculator copy={c.price} />
              <div>
                {c.price.fees.map(([title, text, fee]) => (
                  <div key={title} className="fee">
                    <span>
                      <strong>{title}</strong>
                      {text}
                    </span>
                    <b>{fee}</b>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="block dark spot founders" id="alta">
          <div className="aurora" aria-hidden="true" style={{ opacity: 0.35, top: "10%" }}>
            <i />
            <i />
            <i />
          </div>
          <div className="wrap founders-grid">
            <div>
              <div className="head reveal">
                <h2>{c.founders.title}</h2>
                <p>{c.founders.lead}</p>
              </div>
              <ul className="perks">
                {c.founders.perks.map((perk, index) => (
                  <li
                    key={perk}
                    className="reveal"
                    style={vars({ "--d": `${(index + 1) * 0.05}s` })}
                  >
                    {perk}
                  </li>
                ))}
              </ul>
            </div>
            <AccessRequestForm copy={c.form} locale={locale} />
          </div>
        </section>

        <section className="block light" id="preguntas">
          <div className="wrap">
            <div className="head reveal center">
              <h2>{c.faq.title}</h2>
            </div>
            <div className="faq">
              {c.faq.items.map(([question, answer]) => (
                <details key={question} className="reveal">
                  <summary>{question}</summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap">
          <div className="foot">
            <a className="logo" href="#top" style={{ color: "#fff" }}>
              <Brand />
            </a>
            <span>© 2027 hostar.ia</span>
          </div>
          <div className="foot-big" aria-hidden="true">
            hostar.ia
          </div>
        </div>
      </footer>

      <LandingEffects copy={{ ...c.demo, aiWords: c.manifesto.aiWords }} />
    </div>
  );
};

/** Cómo reserva el huésped desde una IA. */
const Booking = ({ copy }: { copy: LandingCopy["book"] }) => {
  return (
    <section className="block light booking" id="reservas">
      <div className="wrap">
        <div className="book-intro">
          <div className="head">
            <h2>{copy.title}</h2>
            <p>{copy.lead}</p>
          </div>
          <figure className="book-chat">
            {copy.chat.map(([who, text]) => (
              <p key={text} className={who}>
                <span className="trap">{who === "ai" ? copy.ai : copy.guest}: </span>
                {text}
              </p>
            ))}
            <figcaption>{copy.example}</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
};

/** Ocupación de ejemplo de las próximas noches, para las barras del Resumen. */
const BARS = [52, 61, 70, 88, 96, 92, 74, 48, 40, 44, 58, 63, 55, 47, 51, 66, 72, 60, 43, 38].map(
  (percent, day) => [day, `${percent}%`] as const,
);

/** Precios de ejemplo por tipo y noche: [el actual, el que propone la IA]. */
const PRICES: [string, string?][][] = [
  [["89 €"], ["89 €"], ["92 €", "103 €"], ["95 €", "105 €"], ["95 €", "105 €"], ["78 €"]],
  [["65 €"], ["65 €"], ["68 €"], ["70 €"], ["70 €"], ["58 €"]],
  [["119 €"], ["119 €"], ["129 €"], ["135 €"], ["135 €"], ["110 €"]],
];

const SIDE_ICONS: Record<string, ReactNode> = {
  overview: (
    <Icon>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </Icon>
  ),
  ai: (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" />
    </svg>
  ),
  planning: (
    <Icon>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </Icon>
  ),
  arrivals: (
    <Icon>
      <path d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3" />
    </Icon>
  ),
  bookings: (
    <Icon>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M9 14l2 2 4-4" />
    </Icon>
  ),
  guests: (
    <Icon>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0113 0M16 5.2a3.5 3.5 0 010 5.6M18 14.5a6.5 6.5 0 013.5 5.5" />
    </Icon>
  ),
  rates: (
    <Icon>
      <path d="M20 12l-8 8-9-9V3h8z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </Icon>
  ),
  invoices: (
    <Icon>
      <path d="M14 3H6a1 1 0 00-1 1v16a1 1 0 001 1h12a1 1 0 001-1V8zM14 3v5h5M9 13h6M9 17h6" />
    </Icon>
  ),
  settings: (
    <Icon>
      <circle cx="12" cy="12" r="3" />
      <path d="M19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12a7 7 0 00.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z" />
    </Icon>
  ),
};

/** La pantalla fija de la historia: el panel, con datos de ejemplo, cambiando con cada capítulo. */
const StoryWindow = ({ copy }: { copy: LandingCopy }) => {
  const s = copy.story;
  // El mismo menú y en el mismo orden que el panel (features/session/navigation.ts).
  const items: { key: string; label: string; chapter?: number }[] = [
    { key: "overview", label: s.side[0] ?? "", chapter: 0 },
    { key: "ai", label: s.side[1] ?? "" },
    { key: "planning", label: s.side[2] ?? "" },
    { key: "arrivals", label: s.side[3] ?? "" },
    { key: "bookings", label: s.side[4] ?? "", chapter: 1 },
    { key: "guests", label: s.side[5] ?? "" },
    { key: "rates", label: s.side[6] ?? "", chapter: 2 },
    { key: "invoices", label: s.side[7] ?? "" },
    { key: "settings", label: s.side[8] ?? "" },
  ];
  const o = s.overview;
  return (
    <div className="window" aria-hidden="true">
      <aside className="side">
        <div className="logo">
          <Logo size={24} className="mark" />
          <b>
            hostar<span>.ia</span>
          </b>
        </div>
        {items.map((item) => (
          <div
            key={item.key}
            className={item.key === "ai" ? "it ai-it" : "it"}
            data-k={item.chapter}
          >
            {SIDE_ICONS[item.key]}
            {item.label}
          </div>
        ))}
        <div className="hotel">
          <small>Hotel</small>
          {s.hotel}
        </div>
      </aside>
      <div className="main">
        <div className="screen on" data-i="0">
          <h3>{o.title}</h3>
          <div className="sub">{o.subtitle}</div>
          <div className="cards">
            {o.cards.map((card, index) => (
              <div key={card.title} className="card">
                <h4>{card.title}</h4>
                <div className="figs">
                  {card.figures.map(([value, label]) => (
                    <div key={label}>
                      <strong>{value}</strong>
                      <small>{label}</small>
                    </div>
                  ))}
                </div>
                {index === 1 && (
                  <div className="bars">
                    {BARS.map(([day, height]) => (
                      <i key={day} style={{ height }} />
                    ))}
                  </div>
                )}
                {card.note && <p className={index === 2 ? "ok" : undefined}>{card.note}</p>}
                <span className="go">{card.link} →</span>
              </div>
            ))}
          </div>
          <div className="ai-note">
            <Orb className="mini" />
            <div>{rich(o.note)}</div>
          </div>
        </div>

        <div className="screen" data-i="1">
          <h3>{s.incoming.title}</h3>
          <div className="sub">{s.incoming.sub}</div>
          <div className="board">
            {s.incoming.columns.map((column) => (
              <div key={column.title} className="col">
                <div className="col-head">
                  {column.title}
                  <b>{column.count}</b>
                </div>
                {column.cards.map(([name, detail, channel]) => (
                  <div key={name} className="booking-card">
                    <span className="channel">{channel}</span>
                    <strong>{name}</strong>
                    <small>{detail}</small>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="screen" data-i="2" id="rates">
          <h3>{s.rates.title}</h3>
          <div className="sub">{s.rates.sub}</div>
          <div className="month">
            <div className="month-head">
              <b>{s.rates.month}</b>
              <span>{s.rates.plan}</span>
            </div>
            {s.rates.types.map((type, row) => (
              <div key={type} className={row === 0 ? "type hl" : "type"}>
                <small>{type}</small>
                <div className="nights">
                  {s.rates.days.map((day, night) => {
                    const [from, to] = PRICES[row]?.[night] ?? ["", ""];
                    return (
                      <div key={day} className="night">
                        <em>{day}</em>
                        {to ? (
                          <i className="flip">
                            <b className="old">{from}</b>
                            <b className="new">{to}</b>
                          </i>
                        ) : (
                          <b>{from}</b>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="proposal">
            <Orb className="mini" />
            <div>
              {rich(s.rates.proposal)}
              <div className="why">
                {s.rates.why.map((reason) => (
                  <em key={reason}>{reason}</em>
                ))}
              </div>
              <div className="acts">
                <button className="yes" id="rateYes" type="button" tabIndex={-1}>
                  {s.rates.confirm}
                </button>
                <button className="no" type="button" tabIndex={-1}>
                  {s.rates.notNow}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/** Las tarjetas de funciones. */
const Product = ({ copy: c }: { copy: LandingCopy }) => {
  const p = c.product;
  const fileColors = ["#1d6f42", "#334155", "#1d6f42"];
  const fileKinds = ["XLS", "CSV", "XLS"];
  return (
    <section className="block light" id="producto">
      <div className="wrap">
        <div className="head reveal">
          <h2>{p.title}</h2>
          <p>{p.lead}</p>
        </div>
        <div className="bento">
          <div className="tile s6 reveal">
            <div className="viz">
              <div className="flow">
                <div className="ins">
                  {p.attach.ins.map((file, index) => (
                    <span key={file} className="chip" style={vars({ "--d": `${index * 0.3}s` })}>
                      <span className="ic" style={{ background: fileColors[index] }}>
                        {fileKinds[index]}
                      </span>
                      {file}
                    </span>
                  ))}
                </div>
                <Orb size="56px" />
                <div className="outs">
                  {p.attach.outs.map((out, index) => (
                    <span key={out} className="chip" style={vars({ "--d": `${index * 0.3}s` })}>
                      {out}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <h3>{p.attach.title}</h3>
            <p>{p.attach.text}</p>
          </div>
          <div className="tile s3 reveal">
            <div className="viz light-viz">
              <div className="mplan">
                <div className="lane">
                  <i style={{ left: "4%", width: "40%" }} />
                  <i className="b" style={{ left: "55%", width: "38%" }} />
                </div>
                <div className="lane">
                  <i className="c" style={{ left: "20%", width: "30%" }} />
                </div>
                <div className="lane">
                  <i className="b" style={{ left: 0, width: "26%" }} />
                  <i style={{ left: "40%", width: "34%" }} />
                </div>
                <div className="lane">
                  <i style={{ left: "30%", width: "60%" }} />
                </div>
                <div className="lane">
                  <i className="c" style={{ left: "62%", width: "30%" }} />
                </div>
              </div>
            </div>
            <h3>{p.planning.title}</h3>
            <p>{p.planning.text}</p>
          </div>
          <div className="tile s3 reveal" style={vars({ "--d": ".1s" })}>
            <div className="viz light-viz">
              <div className="team">
                <span style={{ background: "#3b4cca" }}>AL</span>
                <span style={{ background: "#334155" }}>MR</span>
                <span style={{ background: "#c2410c" }}>NG</span>
                <Orb className="mini" />
              </div>
            </div>
            <h3>{p.team.title}</h3>
            <p>{p.team.text}</p>
          </div>
        </div>
      </div>
    </section>
  );
};
