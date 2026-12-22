import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types";

type Client = SupabaseClient<Database>;

/** A product's dropship setting as the vendor/admin form edits it. */
export interface ProductDropship {
  enabled: boolean;
  /** Rate dropshippers pay; null while not set. */
  dropshipPrice: number | null;
}

export const EMPTY_DROPSHIP: ProductDropship = { enabled: false, dropshipPrice: null };

// product_dropship is private (vendor of the product, admin/staff); not in the
// generated types yet, hence the casts.
const TABLE = "product_dropship" as never;

/** The product's dropship setting, or "off, no rate" when none is saved. */
export async function getProductDropship(supabase: Client, productId: string): Promise<ProductDropship> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("enabled, dropship_price")
    .eq("product_id", productId)
    .maybeSingle();
  if (error) throw error;
  const row = data as { enabled: boolean; dropship_price: number | null } | null;
  if (!row) return EMPTY_DROPSHIP;
  return { enabled: row.enabled, dropshipPrice: row.dropship_price === null ? null : Number(row.dropship_price) };
}

/** Saves it; a product that is off with no rate keeps no row at all. */
export async function setProductDropship(supabase: Client, productId: string, value: ProductDropship): Promise<void> {
  if (!value.enabled && value.dropshipPrice === null) {
    const { error } = await supabase.from(TABLE).delete().eq("product_id", productId);
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from(TABLE)
    .upsert({ product_id: productId, enabled: value.enabled, dropship_price: value.dropshipPrice } as never);
  if (error) throw error;
}

/** Ids of products switched on for dropshipping, among those this user may see
 *  (a vendor sees their own; admin sees all). For list badges and filters. */
export async function listDropshipProductIds(supabase: Client): Promise<Set<string>> {
  const { data, error } = await supabase.from(TABLE).select("product_id").eq("enabled", true);
  if (error) throw error;
  return new Set(((data ?? []) as { product_id: string }[]).map((r) => r.product_id));
}

/** What's wrong with the setting for this selling price, or null if it can be saved. */
export function dropshipError(value: ProductDropship, sellingPrice: number | null): string | null {
  if (value.dropshipPrice !== null && !(value.dropshipPrice > 0)) return "Dropship price must be more than 0.";
  if (!value.enabled) return null;
  if (value.dropshipPrice === null) return "Enter a dropship price to offer this product for dropshipping.";
  if (sellingPrice !== null && sellingPrice > 0 && value.dropshipPrice >= sellingPrice) {
    return "Dropship price must be lower than the selling price, so dropshippers can make a profit.";
  }
  return null;
}
