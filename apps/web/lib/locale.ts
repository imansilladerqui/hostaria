/** For dates and numbers, in the language the page was sent in. Only for what the browser draws. */
export const locale = () =>
  typeof document !== "undefined" && document.documentElement.lang === "es" ? "es-ES" : "en-GB";
