/** Colour words that end a product name without a dash ("… Embroidery Green"). */
const END_COLOUR =
  /\s+(?:(?:light|dark|deep|navy|sky|royal|ice|baby|tea|dusty|shocking|hot|rose|bottle|olive|sea|mint|off|jet|rust)\s+)?(?:black|white|red|green|blue|yellow|orange|purple|pink|brown|grey|gray|beige|khaki|mustard|teal|maroon|cream|lilac|peach|turquoise|navy|ferozi|zinc|rust|camel)$/i;

/** A design's name without its shade: "Shaffer Shirting - Shade 02" → "Shaffer
 *  Shirting". What follows the last dash goes, else a colour at the very end. */
export function designName(name: string): string {
  const text = name.trim();
  const dash = text.match(/^(.*\S)\s+[-–—]\s+\S.*$/);
  if (dash) return dash[1];
  const base = text.replace(END_COLOUR, "");
  // "Navy Blue" on its own is a name, not a shade of nothing
  return base.includes(" ") ? base : text;
}

/** Just the shade: "Shaffer Shirting - Shade 02" → "Shade 02". */
export function shadeName(name: string): string {
  return name.trim().slice(designName(name).length).replace(/^\s*[-–—]?\s*/, "") || name;
}

/** Shades of one design from one shop share this key. For display only:
 *  every shade stays its own product. */
export function familyKey(p: { vendor_id: string; name: string }): string {
  return `${p.vendor_id}|${designName(p.name).toLowerCase().replace(/\s+/g, " ")}`;
}

/** Reorders a list so shades of one design don't sit side by side: the first
 *  of every design comes first, then the second of each, and so on. A design
 *  with very many shades starts spreading earlier, so it doesn't fill the end.
 *  Nothing is added or dropped, and the same list always gives the same order.
 *  `after` is the key shown just before this list. */
export function diversify<T>(items: T[], keyOf: (item: T) => string, after?: string): T[] {
  const byKey = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = byKey.get(key);
    if (list) list.push(item);
    else byKey.set(key, [item]);
  }
  const families = [...byKey].map(([key, list]) => ({ key, list, used: 0 }));
  const left = (f: (typeof families)[number]) => f.list.length - f.used;
  const out: T[] = [];
  let prev = after;
  let turn = 0;
  while (out.length < items.length) {
    const biggest = families.reduce((a, b) => (left(b) > left(a) ? b : a));
    let pick = biggest;
    // must go now, or its shades would end up next to each other later
    const urgent = biggest.key !== prev && left(biggest) * 2 > items.length - out.length;
    if (!urgent) {
      for (let i = 0; i < families.length; i++) {
        const at = (turn + i) % families.length;
        const f = families[at];
        if (left(f) && f.key !== prev) {
          pick = f;
          turn = at + 1;
          break;
        }
      }
    }
    out.push(pick.list[pick.used++]);
    prev = pick.key;
  }
  return out;
}
