import {
  getPlatformSettings,
  listActivePromotions,
  listCategories,
  listShopCategories,
} from "@kmo/shared/api";
import { supabase } from "@/lib/supabase";

/** Storefront reads through the site's 5-minute cache (/api/public/...),
 *  falling back to asking the database directly if the cache can't answer.
 *  Checkout keeps its own live reads, so its totals always match the order. */
async function viaCache<T>(path: string, direct: () => Promise<T>): Promise<T> {
  try {
    const res = await fetch(`/api/public/${path}`);
    if (res.ok) return (await res.json()) as T;
  } catch {
    // fall through to the direct read
  }
  return direct();
}

export function cachedShopCategories() {
  return viaCache("shop-categories", () => listShopCategories(supabase));
}

export function cachedCategories() {
  return viaCache("categories", () => listCategories(supabase));
}

/** Live deals; up to 50 or 100 of them. */
export function cachedPromotions(limit: 50 | 100 = 100) {
  return viaCache(`promotions?limit=${limit}`, () => listActivePromotions(supabase, limit));
}

export function cachedSettings() {
  return viaCache("settings", () => getPlatformSettings(supabase));
}
