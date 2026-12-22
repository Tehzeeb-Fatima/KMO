/** The three places on the home page where admin can put a category.
 *  Kept in categories.homepage_order. Older, unused values there were small
 *  (0, 1, 2…), so these start at 10 and nothing shows until admin picks it. */
export const HOME_SLOTS = [
  { order: 10, label: "After Discounted items" },
  { order: 20, label: "Before Featured vendors" },
  { order: 30, label: "Last, after View all vendors" },
] as const;

export type HomeSlot = (typeof HOME_SLOTS)[number]["order"];

interface SlotCategory {
  parent_id: string | null;
  show_on_homepage: boolean;
  homepage_order: number;
}

/** The category switched on for one place, if any. */
export function homeSlotCategory<C extends SlotCategory>(categories: C[], order: HomeSlot): C | undefined {
  return categories.find((c) => !c.parent_id && c.show_on_homepage && c.homepage_order === order);
}

/** One product from each shop in turn, so a single shop doesn't fill a section. */
export function mixShops<P extends { vendor_id: string }>(products: P[]): P[] {
  const shops = new Map<string, P[]>();
  for (const p of products) shops.set(p.vendor_id, [...(shops.get(p.vendor_id) ?? []), p]);
  const lists = [...shops.values()];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  return Array.from({ length: longest }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat();
}
