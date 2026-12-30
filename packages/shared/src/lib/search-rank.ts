/** Words of a search, lower-cased, with a plain plural "s" dropped so
 *  "curtains" also matches "Curtain". */
function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((w) =>
    w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w,
  );
}

type Searched = { name: string; brand?: string | null; tags?: string[] | null };

/** Puts products named after the search above the ones that only mention it
 *  in their description. Products that tie keep the order they came in. */
export function rankBySearch<T extends Searched>(rows: T[], search: string): T[] {
  return searchTiers(rows, search).flat();
}

/** The same order, as groups of equally good matches, best group first. */
export function searchTiers<T extends Searched>(rows: T[], search: string): T[][] {
  // "or" and "-word" are search syntax, not words to look for
  const terms = words(search.replace(/(^|\s)-\S+/g, " ")).filter((w) => w !== "or");
  if (!terms.length) return [rows];
  const hits = (text: string) => {
    const have = words(text);
    return terms.filter((t) => have.some((w) => w.startsWith(t))).length;
  };
  const tiers = new Map<number, T[]>();
  for (const row of rows) {
    // hits in the name count before any number of hits elsewhere
    const score = hits(row.name) * (terms.length + 1) + hits(`${row.brand ?? ""} ${(row.tags ?? []).join(" ")}`);
    tiers.set(score, [...(tiers.get(score) ?? []), row]);
  }
  return [...tiers].sort(([a], [b]) => b - a).map(([, list]) => list);
}
