import { renderMail } from "../../../kernel/mail/layout.js";
import type { Mail } from "../../../kernel/mail/mailClient.js";

/** Tells the owner of an account that its password is no longer the same. */
export const passwordChangedMail = (input: { to: string; name: string; link: string }): Mail => ({
  kind: "security",
  to: input.to,
  subject: "Your hostar.ia password was changed",
  ...renderMail({
    preheader: "If it was not you, choose a new one now.",
    title: "Your password was changed",
    paragraphs: [`Hi ${input.name},`, "The password of your account has just been changed."],
    action: { link: input.link, button: "It was not me", tone: "warning" },
    footnote: "If it was you, there is nothing else to do.",
  }),
});
