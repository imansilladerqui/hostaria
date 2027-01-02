import { type Language, textsIn } from "../../../kernel/mail/language.js";
import { renderMail } from "../../../kernel/mail/layout.js";
import type { Mail } from "../../../kernel/mail/mailClient.js";
import texts from "./texts.json" with { type: "json" };

/** Sent to someone who says they forgot their password. */
export const passwordResetMail = (input: {
  to: string;
  name: string;
  link: string;
  language: Language;
}): Mail => {
  const t = textsIn(texts, input.language);
  return {
    kind: "reset",
    to: input.to,
    subject: t("resetSubject"),
    ...renderMail(
      {
        preheader: t("resetPreheader"),
        title: t("resetTitle"),
        paragraphs: [t("hi", { name: input.name }), t("resetLine")],
        action: { link: input.link, button: t("resetTitle") },
        footnote: t("resetFootnote"),
      },
      input.language,
    ),
  };
};
