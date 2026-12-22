import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types";

type Client = SupabaseClient<Database>;

export type PriceStore = Database["public"]["Functions"]["price_update_vendors"]["Returns"][number];
export type PriceProduct = Database["public"]["Functions"]["price_update_products"]["Returns"][number];

/** A price written down in the shop, kept on the phone until it is sent. */
export interface NotedPrice {
  client_ref: string;
  product_id: string;
  new_price: number;
  new_compare_at_price: number | null;
  note?: string | null;
  noted_at: string;
}

export async function listPriceStores(supabase: Client): Promise<PriceStore[]> {
  const { data, error } = await supabase.rpc("price_update_vendors");
  if (error) throw error;
  return data ?? [];
}

export async function listPriceProducts(supabase: Client, vendorId: string): Promise<PriceProduct[]> {
  const { data, error } = await supabase.rpc("price_update_products", { p_vendor_id: vendorId });
  if (error) throw error;
  return data ?? [];
}

/** Sends noted prices for approval. Safe to resend: each one is saved once. */
export async function submitPriceChanges(supabase: Client, items: NotedPrice[]): Promise<number> {
  const { data, error } = await supabase.rpc("submit_price_changes", { p_items: items });
  if (error) throw error;
  return data ?? 0;
}

export interface PriceChangeRow {
  id: string;
  product_id: string;
  old_price: number;
  old_compare_at_price: number | null;
  new_price: number;
  new_compare_at_price: number | null;
  note: string | null;
  noted_at: string;
  submitted_at: string;
  status: "pending" | "approved" | "rejected";
  products: {
    name: string;
    sku: string | null;
    price: number;
    compare_at_price: number | null;
    vendors: { store_name: string } | null;
  } | null;
  profiles: { full_name: string | null } | null;
}

export async function listPriceChanges(
  supabase: Client,
  status: "pending" | "approved" | "rejected",
): Promise<PriceChangeRow[]> {
  const { data, error } = await supabase
    .from("price_change_requests")
    .select(
      "id, product_id, old_price, old_compare_at_price, new_price, new_compare_at_price, note, noted_at, submitted_at, status, " +
        "products(name, sku, price, compare_at_price, vendors(store_name)), profiles!price_change_requests_submitted_by_fkey(full_name)",
    )
    .eq("status", status)
    .order("submitted_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return data as unknown as PriceChangeRow[];
}

/** Admin: approve (applies the prices) or reject. Returns how many changed. */
export async function reviewPriceChanges(supabase: Client, ids: string[], approve: boolean): Promise<number> {
  const { data, error } = await supabase.rpc("review_price_changes", { p_ids: ids, p_approve: approve });
  if (error) throw error;
  return data ?? 0;
}
