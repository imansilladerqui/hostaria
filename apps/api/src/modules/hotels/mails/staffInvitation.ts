import { type Language, textsIn } from "../../../kernel/mail/language.js";
import { renderMail } from "../../../kernel/mail/layout.js";
import type { Mail } from "../../../kernel/mail/mailClient.js";
import texts from "./texts.json" with { type: "json" };

const ROLES = {
  manager: { as: "asManager", name: "roleManager" },
  reception: { as: "asReception", name: "roleReception" },
} as const;

/** To someone new: they choose a password from the link. */
export const staffInvitationMail = (input: {
  to: string;
  name: string;
  inviterName: string;
  hotel: string;
  role: keyof typeof ROLES;
  link: string;
  language: Language;
}): Mail => {
  const t = textsIn(texts, input.language);
  const inviter = input.inviterName;
  const hotel = input.hotel;
  const role = t(ROLES[input.role].as);
  return {
    kind: "invitation",
    to: input.to,
    subject: t("invitationSubject", { hotel }),
    ...renderMail(
      {
        preheader: t("invitationPreheader", { inviter }),
        title: t("join", { hotel }),
        paragraphs: [t("hi", { name: input.name }), t("invitationLine", { inviter, hotel, role })],
        details: {
          rows: [
            [t("hotel"), input.hotel],
            [t("yourRole"), t(ROLES[input.role].name)],
            [t("signInWith"), input.to],
          ],
        },
        action: { link: input.link, button: t("choosePassword") },
        footnote: t("personalLink"),
      },
      input.language,
    ),
  };
};

/** To someone who already has an account: their password still works, or they choose another. */
export const staffAddedMail = (input: {
  to: string;
  name: string;
  inviterName: string;
  hotel: string;
  role: keyof typeof ROLES;
  signIn: string;
  link: string;
  language: Language;
}): Mail => {
  const t = textsIn(texts, input.language);
  const inviter = input.inviterName;
  const hotel = input.hotel;
  const role = t(ROLES[input.role].as);
  return {
    kind: "invitation",
    to: input.to,
    subject: t("addedSubject", { hotel }),
    ...renderMail(
      {
        preheader: t("addedPreheader", { inviter, hotel }),
        title: t("addedTitle", { hotel }),
        paragraphs: [
          t("hi", { name: input.name }),
          t("addedLine", { inviter, hotel, role }),
          t("usualPassword"),
        ],
        details: {
          rows: [
            [t("hotel"), input.hotel],
            [t("yourRole"), t(ROLES[input.role].name)],
            [t("signInAt"), input.signIn],
          ],
        },
        action: { link: input.link, button: t("choosePassword") },
        footnote: t("buttonOnce"),
      },
      input.language,
    ),
  };
};
