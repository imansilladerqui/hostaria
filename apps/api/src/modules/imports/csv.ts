/** A CSV as other systems write it: quoted fields, and commas, semicolons or tabs between them. */
export const parseCsv = (content: string) => {
  const text = content.replace(/^\uFEFF/, "");
  const header = text.slice(0, text.indexOf("\n") + 1 || text.length);
  const count = (mark: string) => header.split(mark).length;
  const separator = [";", "\t"].reduce(
    (best, mark) => (count(mark) > count(best) ? mark : best),
    ",",
  );

  const lines: string[][] = [];
  let line: string[] = [];
  let field = "";
  let quoted = false;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[at + 1] === '"') field += text[++at];
      else quoted = false;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === separator) {
      line.push(field);
      field = "";
    } else if (char === "\n") {
      lines.push([...line, field]);
      line = [];
      field = "";
    } else if (char !== "\r") field += char;
  }
  lines.push([...line, field]);

  const [columns = [], ...rows] = lines
    .map((each) => each.map((value) => value.trim()))
    .filter((each) => each.some(Boolean));
  return { columns, rows };
};
