import { type Language, textsIn } from "./language.js";
import texts from "./texts.json" with { type: "json" };

/** Text typed by people is escaped, or a name with markup would travel inside the message. */
const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
  );

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const INK = "#171433";
const MUTED = "#625e85";
const LINE = "#e0ddf2";
const GROUND = "#f3f2fb";
const ACTION = "#5b46e0";
const WARNING = "#a9214f";
const AI = "#a593ff";

type Fact = [label: string, value: string];

type MailContent = {
  /** The line mail programs show next to the subject. */
  preheader: string;
  title: string;
  paragraphs: string[];
  /** Two moments side by side, such as the check-in and the check-out of a stay. */
  period?: [from: Fact, to: Fact];
  /** Facts the reader will look up again, as a card of rows. The last one can be the total. */
  details?: { rows: Fact[]; total?: Fact };
  /** Only for a message that asks the reader to go somewhere. A warning is for "it was not me". */
  action?: { link: string; button: string; tone?: "warning" };
  /** A picture attached to the message, such as a code to show, with what it is for below it. */
  image?: { id: string; alt: string; caption: string };
  footnote: string;
};

const action = (to: MailContent["action"], small: string, copyLink: string) => {
  if (!to) return "";
  const link = escapeHtml(to.link);
  const colour = to.tone === "warning" ? WARNING : ACTION;
  return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:12px auto 24px"><tr><td align="center" bgcolor="${colour}" style="border-radius:12px"><a href="${link}" style="display:inline-block;padding:16px 34px;font:600 16px ${FONT};color:#ffffff;text-decoration:none">${escapeHtml(to.button)}</a></td></tr></table>
<p style="margin:0 0 4px;text-align:center;${small}">${copyLink}</p>
<p style="margin:0;text-align:center;${small};word-break:break-all"><a href="${link}" style="color:${ACTION}">${link}</a></p>`;
};

const picture = (of: MailContent["image"], small: string) => {
  if (!of) return "";
  return `<p style="margin:8px 0 6px;text-align:center"><img src="cid:${escapeHtml(of.id)}" alt="${escapeHtml(of.alt)}" width="220" height="220" style="display:inline-block;border:0"></p>
<p style="margin:0 0 12px;text-align:center;${small}">${escapeHtml(of.caption)}</p>`;
};

const period = (of: MailContent["period"]) => {
  if (!of) return "";
  const side = ([label, value]: Fact) =>
    `<td width="50%" valign="top" style="padding:16px 18px;background:${GROUND};border:1px solid ${LINE};border-radius:12px"><p style="margin:0 0 4px;font:600 13px ${FONT};color:${MUTED}">${escapeHtml(label)}</p><p style="margin:0;font:700 17px/1.35 ${FONT};color:${INK}">${escapeHtml(value)}</p></td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 12px"><tr>${side(of[0])}<td width="12" style="width:12px;font-size:0">&nbsp;</td>${side(of[1])}</tr></table>`;
};

const card = (details: MailContent["details"]) => {
  if (!details) return "";
  const row = ([label, value]: Fact, index: number, total = false) => {
    const rule = index ? `border-top:1px solid ${LINE};` : "";
    const ground = total ? `background:${GROUND};` : "";
    return `<tr><td style="padding:12px 18px;${rule}${ground}font:13px ${FONT};color:${MUTED}">${escapeHtml(label)}</td><td align="right" style="padding:12px 18px;${rule}${ground}font:${total ? "700 22px" : "600 14px"} ${FONT};color:${INK};word-break:break-word">${escapeHtml(value)}</td></tr>`;
  };
  const rows = details.rows.map((each, index) => row(each, index)).join("");
  const total = details.total ? row(details.total, details.rows.length, true) : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;border:1px solid ${LINE};border-radius:12px;border-collapse:separate;overflow:hidden">${rows}${total}</table>`;
};

/**
 * The frame every message shares; what each one says lives in its own template. Tables, inline
 * styles and no pictures of its own, so it looks the same in Gmail, Outlook and Apple Mail.
 */
export const renderMail = (content: MailContent, language: Language) => {
  const t = textsIn(texts, language);
  const paragraphs = content.paragraphs
    .map(
      (text) =>
        `<p style="margin:0 0 14px;font:16px/1.6 ${FONT};color:${INK}">${escapeHtml(text)}</p>`,
    )
    .join("");
  const small = `font:13px/1.5 ${FONT};color:${MUTED}`;
  const html = `<!doctype html>
<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(content.title)}</title></head>
<body style="margin:0;padding:0;background:${GROUND}">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${GROUND}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${LINE};border-radius:18px;border-collapse:separate;overflow:hidden">
<tr><td align="center" bgcolor="${INK}" style="padding:30px 28px 28px;background:${INK}">
<p style="margin:0 0 18px;font:700 22px ${FONT};color:#ffffff"><span style="color:${AI}">&#10022;</span> hostar<span style="color:${AI}">.ia</span></p>
<h1 style="margin:0;font:700 26px/1.25 ${FONT};color:#ffffff">${escapeHtml(content.title)}</h1>
</td></tr>
<tr><td height="4" bgcolor="${AI}" style="height:4px;line-height:4px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:32px 32px 28px">
${paragraphs}
${period(content.period)}
${card(content.details)}
${picture(content.image, small)}
${action(content.action, small, t("copyLink"))}
</td></tr>
<tr><td style="padding:18px 32px;border-top:1px solid ${LINE};text-align:center;${small}">${escapeHtml(content.footnote)}</td></tr>
</table>
<p style="margin:18px 0 0;font:12px ${FONT};color:${MUTED}"><span style="color:${INK};font-weight:600">${t("motto")}</span></p>
<p style="margin:4px 0 0;font:12px ${FONT};color:${MUTED}">${t("product")}</p>
</td></tr></table>
</body></html>`;
  const { rows = [], total } = content.details ?? {};
  const facts = [...(content.period ?? []), ...rows, ...(total ? [total] : [])].map(
    ([label, value]) => `${label}: ${value}`,
  );
  // The plain version travels beside the designed one, for readers that show no HTML.
  const text = [
    content.title,
    ...content.paragraphs,
    ...facts,
    content.image?.caption,
    content.action?.link,
    content.footnote,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { html, text };
};
