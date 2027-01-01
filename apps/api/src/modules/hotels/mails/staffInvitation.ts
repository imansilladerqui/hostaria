import { renderMail } from "../../../kernel/mail/layout.js";
import type { Mail } from "../../../kernel/mail/mailClient.js";

const ROLES = { manager: "a manager", reception: "a receptionist" };
const ROLE = { manager: "Manager", reception: "Reception" };

/** To someone new: they choose a password from the link. */
export const staffInvitationMail = (input: {
  to: string;
  name: string;
  inviterName: string;
  hotel: string;
  role: keyof typeof ROLES;
  link: string;
}): Mail => ({
  kind: "invitation",
  to: input.to,
  subject: `Your invitation to ${input.hotel} on hostar.ia`,
  ...renderMail({
    preheader: `${input.inviterName} invited you. The link works for 24 hours.`,
    title: `Join ${input.hotel}`,
    paragraphs: [
      `Hi ${input.name},`,
      `${input.inviterName} invited you to work at ${input.hotel} as ${ROLES[input.role]}. Choose your password to get started.`,
    ],
    details: {
      rows: [
        ["Hotel", input.hotel],
        ["Your role", ROLE[input.role]],
        ["You sign in with", input.to],
      ],
    },
    action: { link: input.link, button: "Choose my password" },
    footnote:
      "This link is personal and works once, for 24 hours. If you did not expect it, ignore this message.",
  }),
});

/** To someone who already has an account: their password still works, or they choose another. */
export const staffAddedMail = (input: {
  to: string;
  name: string;
  inviterName: string;
  hotel: string;
  role: keyof typeof ROLES;
  signIn: string;
  link: string;
}): Mail => ({
  kind: "invitation",
  to: input.to,
  subject: `You were added to ${input.hotel} on hostar.ia`,
  ...renderMail({
    preheader: `${input.inviterName} added you to ${input.hotel}.`,
    title: `You are on the ${input.hotel} team`,
    paragraphs: [
      `Hi ${input.name},`,
      `${input.inviterName} added you to ${input.hotel} as ${ROLES[input.role]}.`,
      "Sign in with your usual password, or choose a new one with the button below.",
    ],
    details: {
      rows: [
        ["Hotel", input.hotel],
        ["Your role", ROLE[input.role]],
        ["Sign in at", input.signIn],
      ],
    },
    action: { link: input.link, button: "Choose my password" },
    footnote:
      "The button works once, for 24 hours. If you did not expect this message, ignore it: your password stays as it is.",
  }),
});
