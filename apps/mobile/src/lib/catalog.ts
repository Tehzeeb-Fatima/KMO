import {
  getPlatformSettings,
  listActivePromotions,
  listPublishedProducts,
  listPublishedProductsPage,
  listShopCategories,
  type ProductPage,
  type ProductWithMedia,
} from "@kmo/shared/api";
import { supabase } from "./supabase";

/** Browsing goes through the website's cache, not the database, so more app
 *  users doesn't mean more database traffic. */
export const SITE = "https://karachimartonline.com";

export type Product = ProductWithMedia;
type Filter = NonNullable<Parameters<typeof listPublishedProducts>[1]>;

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${SITE}${path}`);
  if (!res.ok) throw new Error("Could not load. Please try again.");
  return (await res.json()) as T;
}

function query(filter: Filter, offset?: number): string {
  const parts = Object.entries(filter)
    .filter(([, v]) => v !== undefined && v !== false && v !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  if (offset !== undefined) parts.push(`offset=${offset}`);
  return parts.join("&");
}

export async function products(filter: Filter = {}): Promise<Product[]> {
  if (filter.productIds && !filter.productIds.length) return [];
  const q = query(filter);
  return q.length > 6000 ? listPublishedProducts(supabase, filter) : getJson<Product[]>(`/api/products?${q}`);
}

export async function productPage(filter: Filter, offset: number): Promise<ProductPage> {
  if (filter.productIds && !filter.productIds.length) return { products: [], total: 0 };
  const q = query(filter, offset);
  return q.length > 6000
    ? listPublishedProductsPage(supabase, filter, offset, 24)
    : getJson<ProductPage>(`/api/products?${q}`);
}

async function cached<T>(path: string, direct: () => Promise<T>): Promise<T> {
  try {
    return await getJson<T>(`/api/public/${path}`);
  } catch {
    return direct();
  }
}

export const shopCategories = () => cached("shop-categories", () => listShopCategories(supabase));
export const promotions = () => cached("promotions?limit=100", () => listActivePromotions(supabase, 100));
export const settings = () => cached("settings", () => getPlatformSettings(supabase));
