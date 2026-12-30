import { cache } from "react";
import { cachedActivePromotions, cachedServerSupabase } from "./server-cache";
import { listPublishedProducts, toPricingPromotions } from "@kmo/shared/api";
import type { ProductWithMedia } from "@kmo/shared/api";
import { cardPricing, diversify, familyKey, listingCards } from "@kmo/shared/lib";
import type { LandingPage } from "./seo-pages";

/** Read-only client for server-rendered pages (public data only); each read
 *  is reused for 5 minutes across visitors (see server-cache). */
export function serverSupabase() {
  return cachedServerSupabase();
}

export interface CategoryRecord {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
}

export const listAllCategories = cache(async (): Promise<CategoryRecord[]> => {
  const { data } = await serverSupabase().from("categories").select("id, name, slug, parent_id").order("sort_order");
  return (data ?? []) as CategoryRecord[];
});

/** Live product count per category id, only for categories that have some (a
 *  main category also counts its sub-categories) — the same rule the header
 *  and search use to hide empty categories. */
export const liveCategoryIds = cache(async (): Promise<Map<string, number>> => {
  const [categories, { data }] = await Promise.all([
    listAllCategories(),
    serverSupabase().from("category_product_counts").select("category_id, product_count"),
  ]);
  const live = new Map<string, number>();
  for (const r of data ?? []) if (r.product_count > 0) live.set(r.category_id as string, r.product_count as number);
  for (const c of categories) {
    const n = live.get(c.id);
    if (n && c.parent_id) live.set(c.parent_id, (live.get(c.parent_id) ?? 0) + n);
  }
  return live;
});

export interface GridProduct {
  id: string;
  slug: string;
  href?: string;
  name: string;
  vendorName?: string;
  imageUrl?: string;
  price: number;
  compareAtPrice: number | null;
  badgeText: string | null;
}

async function toGridProducts(products: ProductWithMedia[]): Promise<GridProduct[]> {
  const promotions = toPricingPromotions(await cachedActivePromotions(100).catch(() => []));
  const cards = products.flatMap((p) => listingCards(p).map((card) => ({ p, card })));
  return diversify(cards, ({ p }) => familyKey(p)).map(({ p, card }) => {
    const cp = cardPricing(
      { id: p.id, vendorId: p.vendor_id, categoryId: p.category_id, price: p.price, compareAtPrice: p.compare_at_price },
      promotions,
    );
    return {
      id: card.colour ? `${p.id}-${card.colour}` : p.id,
      slug: p.slug,
      href: card.href,
      name: card.name,
      vendorName: p.vendors?.store_name,
      imageUrl: card.imageUrl,
      price: cp.price,
      compareAtPrice: cp.compareAtPrice ?? null,
      badgeText: cp.badgeText ?? null,
    };
  });
}

/** Cached per request: the page and its metadata (noindex when empty) both read it. */
export const categoryProducts = cache(async (categoryId: string): Promise<GridProduct[]> => {
  const products = await listPublishedProducts(serverSupabase(), { categoryId, limit: 60, diverse: true }).catch(() => []);
  return toGridProducts(products);
});

export async function landingProducts(page: LandingPage): Promise<GridProduct[]> {
  const supabase = serverSupabase();
  const categories = await listAllCategories();
  const found = new Map<string, ProductWithMedia>();
  const add = (list: ProductWithMedia[]) => list.forEach((p) => found.set(p.id, p));

  for (const slug of page.categorySlugs ?? []) {
    const cat = categories.find((c) => c.slug === slug);
    if (cat) add(await listPublishedProducts(supabase, { categoryId: cat.id, limit: 60, diverse: true }).catch(() => []));
  }
  for (const term of page.nameTerms ?? []) {
    add(await listPublishedProducts(supabase, { nameContains: term, limit: 60, diverse: true }).catch(() => []));
  }
  for (const vendorSlug of page.vendorSlugs ?? []) {
    const { data: vendor } = await supabase.from("vendors").select("id").eq("slug", vendorSlug).maybeSingle();
    if (vendor) add(await listPublishedProducts(supabase, { vendorId: vendor.id, limit: 60, diverse: true }).catch(() => []));
  }
  return toGridProducts([...found.values()].slice(0, 60));
}
