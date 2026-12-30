/** Los colores de la marca en los correos, los mismos que la landing. */
export const MAIL_COLORS = {
  night: "#0a0e18",
  ink: "#121826",
  inkRaised: "#1f2840",
  inkLine: "#2a3350",
  inkText: "#c9cfdb",
  muted: "#5b6475",
  line: "#e3e6ec",
  ground: "#f6f7f9",
  action: "#3b4cca",
  ai: "#8c98f2",
  aurora: "linear-gradient(120deg,#6fd3ff,#8c98f2 45%,#c58cf2)",
};

export const MAIL_FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/**
 * Todo lo que va dentro de un HTML sale de datos que escribe alguien (el nombre del hotel, el
 * texto de los ajustes): se escapa, o un «<script>» en el nombre de un hotel viajaría en el correo.
 */
export const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
  );
