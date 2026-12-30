import { MAIL_COLORS as C, escapeHtml, MAIL_FONT as FONT } from "./mailStyle.js";

/**
 * La plantilla de los correos. Tablas y estilos en línea, sin imágenes ni fuentes externas:
 * así se ve igual en Gmail, Outlook y Apple Mail, y no depende de que el correo cargue nada.
 * La chispa es un carácter, no una imagen. Todo lo que entra aquí ya viene escapado.
 */
export const layout = (mail: {
  preheader: string;
  title: string;
  paragraphs: string[];
  link?: string;
  button?: string;
  lang?: "es" | "en";
  /** Lo que se dice bajo el botón: cómo copiar el enlace y de quién es. */
  fallback?: string;
  footnote?: string;
}) => {
  const link = mail.link ? escapeHtml(mail.link) : null;
  const en = mail.lang === "en";
  const paragraphs = mail.paragraphs
    .map((text) => `<p style="margin:0 0 16px;font:15px/1.6 ${FONT};color:${C.ink}">${text}</p>`)
    .join("\n");
  return `<!doctype html>
<html lang="${en ? "en" : "es"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${mail.title}</title></head>
<body style="margin:0;padding:0;background:${C.ground}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${mail.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.ground}"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid ${C.line};border-radius:16px;overflow:hidden">
<tr><td height="4" bgcolor="${C.ai}" style="height:4px;line-height:4px;font-size:0;background:${C.aurora}">&nbsp;</td></tr>
<tr><td style="padding:32px 36px 8px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td width="34" height="34" align="center" bgcolor="${C.ink}" style="width:34px;height:34px;border-radius:10px;background:${C.ink};color:${C.ai};font:18px/34px ${FONT}">&#10022;</td>
<td style="padding-left:10px;font:700 20px ${FONT};color:${C.ink};letter-spacing:-0.3px">hostar<span style="color:${C.ai}">.ia</span></td>
</tr></table>
</td></tr>
<tr><td style="padding:24px 36px 8px">
<h1 style="margin:0 0 16px;font:700 24px/1.25 ${FONT};color:${C.ink};letter-spacing:-0.4px">${mail.title}</h1>
${paragraphs}
${
  link
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:12px 0 28px"><tr>
<td bgcolor="${C.action}" style="border-radius:10px;background:${C.action}"><a href="${link}" style="display:inline-block;padding:14px 26px;font:600 15px ${FONT};color:#ffffff;text-decoration:none;border-radius:10px">${mail.button} &rarr;</a></td>
</tr></table>
</td></tr>
<tr><td style="padding:0 36px 32px">
<p style="margin:0 0 6px;font:13px/1.5 ${FONT};color:${C.muted}">${mail.fallback ?? "¿El botón no funciona? Copia este enlace en el navegador:"}</p>
<p style="margin:0 0 20px;font:13px/1.5 ${FONT};word-break:break-all"><a href="${link}" style="color:${C.action}">${link}</a></p>
<p style="margin:0;padding-top:20px;border-top:1px solid ${C.line};font:13px/1.5 ${FONT};color:${C.muted}">${mail.footnote ?? "El enlace es personal y sirve una sola vez. Si no esperabas este correo, ignóralo: sin el enlace nadie puede entrar."}</p>
</td></tr>`
    : `</td></tr>
<tr><td style="padding:0 36px 32px">&nbsp;</td></tr>`
}
</table>
<p style="margin:20px 0 0;font:12px/1.5 ${FONT};color:${C.muted}">hostar.ia · ${en ? "AI-powered hotel management software" : "Software de gestión hotelera con IA"}</p>
</td></tr></table>
</body></html>`;
};
