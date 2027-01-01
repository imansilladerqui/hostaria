import { renderMail } from "../../../kernel/mail/layout.js";
import type { Mail } from "../../../kernel/mail/mailClient.js";

/** Sent to someone who says they forgot their password. */
export const passwordResetMail = (input: { to: string; name: string; link: string }): Mail => ({
  kind: "reset",
  to: input.to,
  subject: "Choose a new hostar.ia password",
  ...renderMail({
    preheader: "The link works for one hour.",
    title: "Choose a new password",
    paragraphs: [`Hi ${input.name},`, "Someone asked to reset the password of your account."],
    action: { link: input.link, button: "Choose a new password" },
    footnote:
      "This link works once, for one hour. If it was not you, ignore this message: nothing changes.",
  }),
});
