import {
  listPublishedProducts,
  listPublishedProductsPage,
  type ProductPage,
  type ProductWithMedia,
} from "@kmo/shared/api";
import { supabase } from "@/lib/supabase";

type Filter = NonNullable<Parameters<typeof listPublishedProducts>[1]>;

function toParams(filter: Filter): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter).sort(([a], [b]) => a.localeCompare(b))) {
    if (value !== undefined && value !== false && value !== "") params.set(key, String(value));
  }
  return params;
}

async function fromCache<T>(query: string): Promise<T> {
  const res = await fetch(`/api/products?${query}`);
  if (!res.ok) throw new Error("Could not load products.");
  return (await res.json()) as T;
}

/** listPublishedProducts for the storefront, answered from the site's cache. */
export async function cachedProducts(filter: Filter = {}): Promise<ProductWithMedia[]> {
  if (filter.productIds && filter.productIds.length === 0) return [];
  const query = toParams(filter).toString();
  // too long for one address: read directly instead
  if (query.length > 6000) return listPublishedProducts(supabase, filter);
  return fromCache<ProductWithMedia[]>(query);
}

/** One page of 24, for "Load more". */
export async function cachedProductPage(filter: Filter, offset: number): Promise<ProductPage> {
  if (filter.productIds && filter.productIds.length === 0) return { products: [], total: 0 };
  const params = toParams(filter);
  params.set("offset", String(offset));
  const query = params.toString();
  if (query.length > 6000) return listPublishedProductsPage(supabase, filter, offset, 24);
  return fromCache<ProductPage>(query);
}
