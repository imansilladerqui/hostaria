/** What both dashboards say about their figures. */

export const SHORT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** How today compares with yesterday, in words. */
export const versus = (
  today: number,
  yesterday: number,
  say: (value: number) => string = String,
) => {
  const by = Math.round((today - yesterday) * 100) / 100;
  if (by === 0) return { change: "Same as yesterday", trend: "flat" as const };
  return {
    change: `${say(Math.abs(by))} ${by > 0 ? "more" : "less"} than yesterday`,
    trend: by > 0 ? ("up" as const) : ("down" as const),
  };
};
