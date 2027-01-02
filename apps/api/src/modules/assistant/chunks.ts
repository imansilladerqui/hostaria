/** Small enough to send several, large enough to keep an idea whole. */
export const CHUNK_CHARS = 800;

const cut = (paragraph: string) => {
  const pieces: string[] = [];
  let rest = paragraph;
  while (rest.length > CHUNK_CHARS) {
    // At the last space that fits; a single endless word is cut where it must.
    const space = rest.lastIndexOf(" ", CHUNK_CHARS);
    const at = space > 0 ? space : CHUNK_CHARS;
    pieces.push(rest.slice(0, at));
    rest = rest.slice(at).trim();
  }
  return [...pieces, rest];
};

/** A document by its paragraphs, short neighbours together. */
export const chunksOf = (content: string) => {
  const paragraphs = content
    .split(/\n\s*\n/)
    .map((each) => each.trim())
    .filter(Boolean)
    .flatMap(cut);
  const chunks: string[] = [];
  for (const paragraph of paragraphs) {
    const last = chunks.at(-1);
    if (last && last.length + paragraph.length + 2 <= CHUNK_CHARS) {
      chunks[chunks.length - 1] = `${last}\n\n${paragraph}`;
    } else {
      chunks.push(paragraph);
    }
  }
  return chunks;
};

/** The words of a question, as a search for any of them. */
export const anyWordOf = (question: string) =>
  (question.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .slice(0, 30)
    .map((word) => word.replace(/[áéíóúü]/g, (letter) => letter.normalize("NFD")[0] as string))
    .join(" | ");
