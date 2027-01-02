import { type Language, textsIn } from "../../../kernel/mail/language.js";
import { renderMail } from "../../../kernel/mail/layout.js";
import type { Mail } from "../../../kernel/mail/mailClient.js";
import texts from "./texts.json" with { type: "json" };

/** Sent to someone invited to administer the platform. */
export const adminInvitationMail = (input: {
  to: string;
  name: string;
  inviterName: string;
  link: string;
  language: Language;
}): Mail => {
  const t = textsIn(texts, input.language);
  const inviter = input.inviterName;
  return {
    kind: "invitation",
    to: input.to,
    subject: t("adminSubject"),
    ...renderMail(
      {
        preheader: t("adminPreheader", { inviter }),
        title: t("adminTitle"),
        paragraphs: [t("hi", { name: input.name }), t("adminLine", { inviter })],
        action: { link: input.link, button: t("choosePassword") },
        footnote: t("personalLink"),
      },
      input.language,
    ),
  };
};
