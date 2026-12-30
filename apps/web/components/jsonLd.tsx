/**
 * Datos estructurados (schema.org en JSON-LD). Es lo que leen Google y los motores de IA para
 * entender QUÉ es la página sin adivinarlo del texto: la base del SEO y del GEO.
 * Se escapa «<» para que un texto con «</script>» no pueda cerrar la etiqueta.
 */
export const JsonLd = ({ data }: { data: Record<string, unknown> }) => (
  <script
    type="application/ld+json"
    // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON propio, escapado arriba.
    dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
  />
);
