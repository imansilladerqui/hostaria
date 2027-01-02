/** Kept in a cookie, so the server paints the page in it from the first moment. */
export const THEME_COOKIE = "theme";
export type Theme = "light" | "dark";

export const themeOf = (value: string | undefined): Theme => (value === "dark" ? "dark" : "light");
