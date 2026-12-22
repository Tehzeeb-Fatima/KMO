interface Searchable {
  name: string;
  sku?: string | null;
  brand?: string | null;
  tags?: string[] | null;
  product_variants?: { sku?: string | null; option_value?: string | null }[] | null;
  vendors?: { store_name?: string | null } | null;
}

/** Whether a product fits what was typed: every word must appear somewhere in
 *  its name, SKU, brand, tags, options or store, in any order. */
export function productMatchesSearch(p: Searchable, text: string): boolean {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const all = [
    p.name,
    p.sku,
    p.brand,
    ...(p.tags ?? []),
    p.vendors?.store_name,
    ...(p.product_variants ?? []).flatMap((v) => [v.sku, v.option_value]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return words.every((w) => all.includes(w));
}
