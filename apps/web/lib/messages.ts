import { designMessages, type Language } from "@hostaria/design-system";
import account from "@/locales/account.json";
import activity from "@/locales/activity.json";
import admins from "@/locales/admins.json";
import assistant from "@/locales/assistant.json";
import auth from "@/locales/auth.json";
import bookings from "@/locales/bookings.json";
import checkin from "@/locales/checkin.json";
import common from "@/locales/common.json";
import guests from "@/locales/guests.json";
import hotels from "@/locales/hotels.json";
import imports from "@/locales/imports.json";
import landing from "@/locales/landing.json";
import pages from "@/locales/pages.json";
import planning from "@/locales/planning.json";

const domains = {
  account,
  activity,
  admins,
  assistant,
  auth,
  bookings,
  checkin,
  common,
  guests,
  hotels,
  imports,
  landing,
  pages,
  planning,
};

type Domains = typeof domains;

/** A text's key: its domain, then its name in that domain's file. */
export type Key = { [D in keyof Domains]: `${D}.${keyof Domains[D] & string}` }[keyof Domains];

/** Each domain file holds every language of a text; a screen is sent the one it is read in. */
export const messagesFor = (language: Language) => ({
  ...Object.fromEntries(
    Object.entries(domains).map(([domain, texts]) => [
      domain,
      Object.fromEntries(Object.entries(texts).map(([name, text]) => [name, text[language]])),
    ]),
  ),
  ds: designMessages[language],
});
