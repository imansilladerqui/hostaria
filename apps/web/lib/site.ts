/** What search engines and assistants are told about the site. Server only. */

/** The public address, read when a page is asked for: one build serves any domain. */
export const siteUrl = () => process.env.PUBLIC_URL ?? "http://hostaria.localhost:3100";

export const DESCRIPTION =
  "Free, AI-first hotel management software: bookings, room planning, guests, check-in and payments, from the screen, an AI assistant or the terminal.";
