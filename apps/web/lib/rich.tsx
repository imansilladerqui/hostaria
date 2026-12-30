import { Fragment, type ReactNode } from "react";

/**
 * Los textos editables (las traducciones) marcan la negrita con `**así**`, como en WhatsApp o
 * Markdown. Aquí se convierte en etiquetas de verdad. Nunca se interpreta HTML: un texto con
 * `<script>` se ve tal cual, escrito.
 */
const parts = (text: string) => text.split(/\*\*(.+?)\*\*/g);

/** Para React: las partes impares son las que iban entre `**`. */
export const rich = (text: string, Bold: "strong" | "b" = "strong"): ReactNode =>
  parts(text).map((part, index) =>
    // biome-ignore lint/suspicious/noArrayIndexKey: las partes de un texto fijo no cambian de orden.
    index % 2 ? <Bold key={index}>{part}</Bold> : <Fragment key={index}>{part}</Fragment>,
  );

/** Para el DOM a mano (las animaciones de la landing): nodos de texto y <strong>, sin innerHTML. */
export const richNodes = (text: string): Node[] =>
  parts(text).map((part, index) => {
    if (!(index % 2)) return document.createTextNode(part);
    const bold = document.createElement("strong");
    bold.textContent = part;
    return bold;
  });
