/** Text typed by people is escaped, or a name with markup would travel inside the message. */
const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
  );

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const INK = "#121826";
const MUTED = "#5b6475";
const LINE = "#e3e6ec";
const GROUND = "#f6f7f9";
const ACTION = "#3b4cca";
const AI = "#8c98f2";

export type MailContent = {
  /** The line mail programs show next to the subject. */
  preheader: string;
  title: string;
  paragraphs: string[];
  /** Facts the reader will look up again, as a card of rows. The last one can be the total. */
  details?: { rows: [label: string, value: string][]; total?: [label: string, value: string] };
  /** Only for a message that asks the reader to go somewhere. */
  action?: { link: string; button: string };
  footnote: string;
};

const action = (to: MailContent["action"], small: string) => {
  if (!to) return "";
  const link = escapeHtml(to.link);
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:12px 0 28px"><tr><td bgcolor="${ACTION}" style="border-radius:10px"><a href="${link}" style="display:inline-block;padding:14px 26px;font:600 15px ${FONT};color:#ffffff;text-decoration:none">${escapeHtml(to.button)}</a></td></tr></table>
<p style="margin:0 0 6px;${small}">If the button does not work, copy this link into your browser:</p>
<p style="margin:0 0 20px;${small};word-break:break-all"><a href="${link}" style="color:${ACTION}">${link}</a></p>`;
};

const card = (details: MailContent["details"]) => {
  if (!details) return "";
  const row = ([label, value]: [string, string], total = false) => {
    const rule = total ? `border-top:1px solid ${LINE};` : "";
    return `<tr><td style="padding:10px 18px;${rule}font:13px ${FONT};color:${MUTED}">${escapeHtml(label)}</td><td align="right" style="padding:10px 18px;${rule}font:${total ? "700 20px" : "600 14px"} ${FONT};color:${INK}">${escapeHtml(value)}</td></tr>`;
  };
  const rows = details.rows.map((each) => row(each)).join("");
  const total = details.total ? row(details.total, true) : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;background:${GROUND};border:1px solid ${LINE};border-radius:12px">${rows}${total}</table>`;
};

/**
 * The frame every message shares; what each one says lives in its own template. Tables, inline
 * styles and no images, so it looks the same in Gmail, Outlook and Apple Mail.
 */
export const renderMail = (content: MailContent) => {
  const paragraphs = content.paragraphs
    .map(
      (text) =>
        `<p style="margin:0 0 16px;font:15px/1.6 ${FONT};color:${INK}">${escapeHtml(text)}</p>`,
    )
    .join("");
  const small = `font:13px/1.5 ${FONT};color:${MUTED}`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(content.title)}</title></head>
<body style="margin:0;padding:0;background:${GROUND}">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${GROUND}"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid ${LINE};border-radius:16px;overflow:hidden">
<tr><td height="4" bgcolor="${AI}" style="height:4px;line-height:4px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:32px 36px">
<p style="margin:0 0 24px;font:700 20px ${FONT};color:${INK}">hostar<span style="color:${AI}">.ia</span></p>
<h1 style="margin:0 0 16px;font:700 24px/1.25 ${FONT};color:${INK}">${escapeHtml(content.title)}</h1>
${paragraphs}
${card(content.details)}
${action(content.action, small)}
<p style="margin:0;padding-top:20px;border-top:1px solid ${LINE};${small}">${escapeHtml(content.footnote)}</p>
</td></tr></table>
</td></tr></table>
</body></html>`;
  const { rows = [], total } = content.details ?? {};
  const facts = [...rows, ...(total ? [total] : [])].map(([label, value]) => `${label}: ${value}`);
  // The plain version travels beside the designed one, for readers that show no HTML.
  const text = [
    content.title,
    ...content.paragraphs,
    ...facts,
    content.action?.link,
    content.footnote,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { html, text };
};
