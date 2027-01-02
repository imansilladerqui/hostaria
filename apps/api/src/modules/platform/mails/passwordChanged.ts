import { type Language, textsIn } from "../../../kernel/mail/language.js";
import { renderMail } from "../../../kernel/mail/layout.js";
import type { Mail } from "../../../kernel/mail/mailClient.js";
import texts from "./texts.json" with { type: "json" };

/** Tells the owner of an account that its password is no longer the same. */
export const passwordChangedMail = (input: {
  to: string;
  name: string;
  link: string;
  language: Language;
}): Mail => {
  const t = textsIn(texts, input.language);
  return {
    kind: "security",
    to: input.to,
    subject: t("changedSubject"),
    ...renderMail(
      {
        preheader: t("changedPreheader"),
        title: t("changedTitle"),
        paragraphs: [t("hi", { name: input.name }), t("changedLine")],
        action: { link: input.link, button: t("notMe"), tone: "warning" },
        footnote: t("changedFootnote"),
      },
      input.language,
    ),
  };
};
