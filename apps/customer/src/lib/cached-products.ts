import { listPublishedProducts, type ProductWithMedia } from "@kmo/shared/api";
import { supabase } from "@/lib/supabase";

type Filter = NonNullable<Parameters<typeof listPublishedProducts>[1]>;

/** listPublishedProducts for the storefront, answered from the site's cache. */
export async function cachedProducts(filter: Filter = {}): Promise<ProductWithMedia[]> {
  if (filter.productIds && filter.productIds.length === 0) return [];
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter).sort(([a], [b]) => a.localeCompare(b))) {
    if (value !== undefined && value !== false && value !== "") params.set(key, String(value));
  }
  const query = params.toString();
  // too long for one address: read directly instead
  if (query.length > 6000) return listPublishedProducts(supabase, filter);
  const res = await fetch(`/api/products?${query}`);
  if (!res.ok) throw new Error("Could not load products.");
  return (await res.json()) as ProductWithMedia[];
}
