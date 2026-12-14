/** Words of a search, lower-cased, with a plain plural "s" dropped so
 *  "curtains" also matches "Curtain". */
function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((w) =>
    w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w,
  );
}

/** Puts products named after the search above the ones that only mention it
 *  in their description. Products that tie keep the order they came in. */
export function rankBySearch<T extends { name: string; brand?: string | null; tags?: string[] | null }>(
  rows: T[],
  search: string,
): T[] {
  // "or" and "-word" are search syntax, not words to look for
  const terms = words(search.replace(/(^|\s)-\S+/g, " ")).filter((w) => w !== "or");
  if (!terms.length) return rows;
  const hits = (text: string) => {
    const have = words(text);
    return terms.filter((t) => have.some((w) => w.startsWith(t))).length;
  };
  return rows
    .map((row, i) => ({
      row,
      i,
      name: hits(row.name),
      other: hits(`${row.brand ?? ""} ${(row.tags ?? []).join(" ")}`),
    }))
    .sort((a, b) => b.name - a.name || b.other - a.other || a.i - b.i)
    .map((x) => x.row);
}
