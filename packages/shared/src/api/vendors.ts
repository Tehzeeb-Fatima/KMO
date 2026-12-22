import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types";
import { fileExt, uploadMedia } from "./media";

type Client = SupabaseClient<Database>;
type VendorRow = Database["public"]["Tables"]["vendors"]["Row"];
type VendorUpdate = Database["public"]["Tables"]["vendors"]["Update"];
type VendorInsert = Database["public"]["Tables"]["vendors"]["Insert"];

type ContactRow = { vendor_id: string; phone: string | null; address: string | null };

/** Phone and address live in `vendor_contacts`, readable only by the store's
 *  owner, admin and staff; for anyone else this returns the rows unchanged
 *  (both fields empty). */
export async function withVendorContacts<T extends { id: string; phone?: string | null; address?: string | null }>(
  supabase: Client,
  rows: T[],
): Promise<T[]> {
  if (!rows.length) return rows;
  const { data } = await (supabase as unknown as SupabaseClient)
    .from("vendor_contacts")
    .select("vendor_id, phone, address")
    .in("vendor_id", rows.map((r) => r.id));
  const byId = new Map(((data ?? []) as ContactRow[]).map((c) => [c.vendor_id, c]));
  return rows.map((r) => {
    const c = byId.get(r.id);
    return c ? { ...r, phone: c.phone ?? r.phone ?? null, address: c.address ?? r.address ?? null } : r;
  });
}

async function withContact<T extends { id: string } | null>(supabase: Client, row: T): Promise<T> {
  if (!row) return row;
  return (await withVendorContacts(supabase, [row as { id: string }]))[0] as T;
}

/** The signed-in vendor's own store row (owner_id = current user).
 *
 * Filters explicitly by owner_id rather than relying on RLS alone: the
 * `vendors` table also has a public-select policy for approved vendors, so
 * an unfiltered select on an approved vendor's own account returns every
 * approved vendor row (Postgres ORs permissive RLS policies together) and
 * `.maybeSingle()` throws "multiple rows returned" — which left the Store
 * Settings page stuck on "Loading your store…" forever. */
export async function getMyVendor(supabase: Client): Promise<VendorRow | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("vendors")
    .select("*")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (error) throw error;
  return withContact(supabase, data);
}

export async function createVendor(
  supabase: Client,
  input: VendorInsert,
): Promise<VendorRow> {
  const { data, error } = await supabase
    .from("vendors")
    .insert(input)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateMyVendor(
  supabase: Client,
  vendorId: string,
  patch: VendorUpdate,
): Promise<VendorRow> {
  const { data, error } = await supabase
    .from("vendors")
    .update(patch)
    .eq("id", vendorId)
    .select("*")
    .single();
  if (error) throw error;
  return withContact(supabase, data);
}

/** Public storefront lookup — RLS only allows approved, non-suspended rows through. */
export async function getVendorBySlug(
  supabase: Client,
  slug: string,
): Promise<VendorRow | null> {
  const { data, error } = await supabase
    .from("vendors")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Admin: every vendor, optionally filtered by status. */
export async function listVendors(
  supabase: Client,
  filter?: { status?: VendorRow["verification_status"]; search?: string },
): Promise<VendorRow[]> {
  let query = supabase.from("vendors").select("*").order("created_at", {
    ascending: false,
  });
  if (filter?.status) query = query.eq("verification_status", filter.status);
  if (filter?.search) query = query.ilike("store_name", `%${filter.search}%`);
  const { data, error } = await query;
  if (error) throw error;
  return withVendorContacts(supabase, data);
}

/** Storefront list: approved vendors with at least one live product. A new
 *  store stays off the vendors page and home page until its first product is
 *  approved; its own page still opens by direct link. */
export async function listShopVendors(supabase: Client, filter?: { search?: string }): Promise<VendorRow[]> {
  let query = supabase
    .from("vendors")
    .select("*, products!inner(id)")
    .eq("verification_status", "approved")
    .eq("products.status", "published")
    .limit(1, { foreignTable: "products" })
    .order("created_at", { ascending: false });
  if (filter?.search) query = query.ilike("store_name", `%${filter.search}%`);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map(({ products: _p, ...v }) => v as VendorRow);
}

export async function getVendorById(
  supabase: Client,
  id: string,
): Promise<VendorRow | null> {
  const { data, error } = await supabase
    .from("vendors")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return withContact(supabase, data);
}

/**
 * Sets a vendor's verification status and keeps `profiles.pending_vendor` in
 * sync (true only while awaiting the first decision) so the vendor app's
 * "pending approval" gate from Module 1 unlocks as soon as an admin decides.
 */
export async function setVendorStatus(
  supabase: Client,
  vendorId: string,
  status: VendorRow["verification_status"],
): Promise<VendorRow> {
  const { data, error } = await supabase
    .from("vendors")
    .update({ verification_status: status })
    .eq("id", vendorId)
    .select("*")
    .single();
  if (error) throw error;

  await supabase
    .from("profiles")
    .update({ pending_vendor: status === "pending" })
    .eq("id", data.owner_id);

  return data;
}

/** Permanently removes a vendor and everything scoped to it (products, images,
 *  payouts, coupons, conversations, category/courier assignments — all
 *  `on delete cascade`). Refuses to run if the vendor has any orders, since
 *  `orders.vendor_id` deliberately does NOT cascade: real transaction/order
 *  history must never be deletable, only the vendor record itself — suspend
 *  a vendor with history instead of deleting it. */
export async function deleteVendor(supabase: Client, vendorId: string): Promise<void> {
  const { count, error: countError } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("vendor_id", vendorId);
  if (countError) throw countError;
  if (count && count > 0) {
    throw new Error(
      `This vendor has ${count} order${count === 1 ? "" : "s"} on record and can't be deleted — suspend it instead to keep that history intact.`,
    );
  }

  const { error } = await supabase.from("vendors").delete().eq("id", vendorId);
  if (error) throw error;
}

/** Applies one status to many vendors. Returns how many failed. */
export async function bulkSetVendorStatus(
  supabase: Client,
  vendorIds: string[],
  status: VendorRow["verification_status"],
): Promise<{ failed: number }> {
  const results = await Promise.allSettled(
    vendorIds.map((id) => setVendorStatus(supabase, id, status)),
  );
  return { failed: results.filter((r) => r.status === "rejected").length };
}

/** Deletes many vendors. Vendors with order history are skipped and reported back. */
export async function bulkDeleteVendors(
  supabase: Client,
  vendorIds: string[],
): Promise<{ deleted: number; failed: { id: string; message: string }[] }> {
  const results = await Promise.allSettled(vendorIds.map((id) => deleteVendor(supabase, id)));
  const failed: { id: string; message: string }[] = [];
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      failed.push({ id: vendorIds[i], message: r.reason instanceof Error ? r.reason.message : "Failed" });
    }
  });
  return { deleted: vendorIds.length - failed.length, failed };
}

/** Upload a logo/cover image to the `vendor-media` bucket and return its public URL. */
export async function uploadVendorMedia(
  supabase: Client,
  vendorId: string,
  kind: "logo" | "cover",
  file: File,
): Promise<string> {
  const url = await uploadMedia(supabase, "vendor-media", `${vendorId}/${kind}.${fileExt(file)}`, file);
  // Same path on every re-upload, so add a version or browsers keep the old image.
  return `${url}?v=${Date.now()}`;
}

export async function isFollowingVendor(
  supabase: Client,
  customerId: string,
  vendorId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("vendor_follows")
    .select("vendor_id")
    .eq("customer_id", customerId)
    .eq("vendor_id", vendorId)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

export async function followVendor(
  supabase: Client,
  customerId: string,
  vendorId: string,
): Promise<void> {
  const { error } = await supabase
    .from("vendor_follows")
    .upsert({ customer_id: customerId, vendor_id: vendorId }, { onConflict: "customer_id,vendor_id" });
  if (error) throw error;
}

export async function unfollowVendor(
  supabase: Client,
  customerId: string,
  vendorId: string,
): Promise<void> {
  const { error } = await supabase
    .from("vendor_follows")
    .delete()
    .eq("customer_id", customerId)
    .eq("vendor_id", vendorId);
  if (error) throw error;
}

/** Vendors a customer follows, for their account "Followed stores" page. */
export async function listFollowedVendors(
  supabase: Client,
  customerId: string,
): Promise<VendorRow[]> {
  const { data, error } = await supabase
    .from("vendor_follows")
    .select("vendors(*)")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as unknown as { vendors: VendorRow | null }[])
    .map((row) => row.vendors)
    .filter((v): v is VendorRow => v !== null);
}

type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];

/** Categories an admin has assigned to a vendor — the only categories that
 *  vendor's "Add product" form may offer. */
export async function listVendorCategories(
  supabase: Client,
  vendorId: string,
): Promise<CategoryRow[]> {
  const { data, error } = await supabase
    .from("vendor_categories")
    .select("categories(*)")
    .eq("vendor_id", vendorId);
  if (error) throw error;
  return (data as unknown as { categories: CategoryRow }[])
    .map((row) => row.categories)
    .filter(Boolean);
}

/** Admin: every vendor's assigned category names in one query, for the
 *  vendors list table's Category column. */
export async function listVendorCategoryNames(
  supabase: Client,
): Promise<Record<string, string[]>> {
  const { data, error } = await supabase
    .from("vendor_categories")
    .select("vendor_id, categories(name)");
  if (error) throw error;
  const map: Record<string, string[]> = {};
  for (const row of data as unknown as { vendor_id: string; categories: CategoryRow | null }[]) {
    if (!row.categories) continue;
    (map[row.vendor_id] ??= []).push(row.categories.name);
  }
  return map;
}

/** Admin only (RLS): replaces a vendor's full category assignment with
 *  exactly this set. */
export async function setVendorCategories(
  supabase: Client,
  vendorId: string,
  categoryIds: string[],
): Promise<void> {
  const { error: deleteError } = await supabase
    .from("vendor_categories")
    .delete()
    .eq("vendor_id", vendorId);
  if (deleteError) throw deleteError;

  if (categoryIds.length === 0) return;

  const { error: insertError } = await supabase
    .from("vendor_categories")
    .insert(categoryIds.map((category_id) => ({ vendor_id: vendorId, category_id })));
  if (insertError) throw insertError;
}
