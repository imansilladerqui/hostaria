import type { T } from "@/lib/i18n";
import { locale } from "@/lib/locale";
/** What both dashboards say about their figures. */

export const shortDay = (date: Date) =>
  new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", timeZone: "UTC" }).format(
    date,
  );

/** How today compares with yesterday, in words. */
export const versus = (
  today: number,
  yesterday: number,
  t: T,
  say: (value: number) => string = String,
) => {
  const by = Math.round((today - yesterday) * 100) / 100;
  if (by === 0) return { change: t("hotels.sameAsYesterday"), trend: "flat" as const };
  return {
    change: t(by > 0 ? "hotels.moreThanYesterday" : "hotels.lessThanYesterday", {
      value: say(Math.abs(by)),
    }),
    trend: by > 0 ? ("up" as const) : ("down" as const),
  };
};
