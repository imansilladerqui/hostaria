import { renderMail } from "../../../kernel/mail/layout.js";
import type { Mail } from "../../../kernel/mail/mailClient.js";

/** Sent to someone invited to administer the platform. */
export const adminInvitationMail = (input: {
  to: string;
  name: string;
  inviterName: string;
  link: string;
}): Mail => ({
  kind: "invitation",
  to: input.to,
  subject: "Your invitation to administer hostar.ia",
  ...renderMail({
    preheader: `${input.inviterName} invited you. The link works for 24 hours.`,
    title: "You are invited to hostar.ia",
    paragraphs: [
      `Hi ${input.name},`,
      `${input.inviterName} invited you to administer hostar.ia. Choose your password to get started.`,
    ],
    action: { link: input.link, button: "Choose my password" },
    footnote:
      "This link is personal and works once, for 24 hours. If you did not expect it, ignore this message.",
  }),
});
