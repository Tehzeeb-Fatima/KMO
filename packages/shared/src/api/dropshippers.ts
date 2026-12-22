import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types";
import { functionError } from "./function-error";

type Client = SupabaseClient<Database>;

// The dropship tables/functions aren't in the generated types yet, hence the casts.
const TABLE = "dropshippers" as never;

export type DropshipperStatus = "pending" | "approved" | "rejected" | "suspended";
export type PayoutMethod = "bank" | "jazzcash" | "easypaisa";

export interface Dropshipper {
  id: string;
  full_name: string;
  phone: string;
  city: string | null;
  business_name: string | null;
  cnic: string | null;
  payout_method: PayoutMethod | null;
  payout_account_title: string | null;
  payout_account_number: string | null;
  bank_name: string | null;
  status: DropshipperStatus;
  admin_note: string | null;
  approved_at: string | null;
  created_at: string;
  /** Admin-set; null = the platform default. */
  commission_rate: number | null;
  delivery_fee: number | null;
  /** Their own store page: karachimartonline.com/s/<store_slug>. */
  store_slug: string | null;
  store_name: string | null;
  store_on: boolean;
  /** Name on the parcel by default: KMO, or their store name. */
  ship_as_default?: "kmo" | "store";
}

export type DropshipperEditable = Pick<
  Dropshipper,
  | "full_name"
  | "phone"
  | "city"
  | "business_name"
  | "cnic"
  | "payout_method"
  | "payout_account_title"
  | "payout_account_number"
  | "bank_name"
>;

/** The signed-in user's dropshipper application, or null if they never applied. */
export async function getMyDropshipper(supabase: Client, userId: string): Promise<Dropshipper | null> {
  const { data, error } = await supabase.from(TABLE).select("*").eq("id", userId).maybeSingle();
  if (error) throw error;
  return data as Dropshipper | null;
}

/** An existing KMO account applying to become a dropshipper (starts pending). */
export async function applyAsDropshipper(supabase: Client, userId: string, input: DropshipperEditable): Promise<void> {
  const { error } = await supabase.from(TABLE).insert({ ...input, id: userId, status: "pending" } as never);
  if (error) throw error;
}

export async function updateMyDropshipper(supabase: Client, userId: string, input: Partial<DropshipperEditable>): Promise<void> {
  const { error } = await supabase.from(TABLE).update(input as never).eq("id", userId);
  if (error) throw error;
}

// ---- catalog (approved dropshippers only; never includes vendor details) ----

export interface DropshipCatalogItem {
  product_id: string;
  name: string;
  price: number;
  dropship_price: number;
  stock_quantity: number;
  image_url: string | null;
  category_name: string | null;
  on_website: boolean;
  total: number;
}

export async function listDropshipCatalog(
  supabase: Client,
  opts: { search?: string; category?: string; limit?: number; offset?: number } = {},
): Promise<DropshipCatalogItem[]> {
  const { data, error } = await supabase.rpc("dropship_catalog" as never, {
    // "%" lets other words sit between the typed ones
    p_search: opts.search?.trim().replace(/\s+/g, "%") ?? null,
    p_category: opts.category ?? null,
    p_limit: opts.limit ?? 40,
    p_offset: opts.offset ?? 0,
  } as never);
  if (error) throw error;
  return (data ?? []) as DropshipCatalogItem[];
}

export interface DropshipProductDetail {
  id: string;
  name: string;
  description: string | null;
  description_ur: string | null;
  price: number;
  dropship_price: number;
  stock_quantity: number;
  video_url: string | null;
  category_name: string | null;
  on_website: boolean;
  slug: string | null;
  images: string[];
  variants: { id: string; option_name: string; option_value: string; stock_quantity: number; price_override: number | null }[];
}

export async function getDropshipProduct(supabase: Client, productId: string): Promise<DropshipProductDetail | null> {
  const { data, error } = await supabase.rpc("dropship_product" as never, { p_product: productId } as never);
  if (error) throw error;
  return data as DropshipProductDetail | null;
}

// ---- admin ----

export async function adminListDropshippers(supabase: Client): Promise<Dropshipper[]> {
  const { data, error } = await supabase.from(TABLE).select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Dropshipper[];
}

/** Login emails of these dropshippers, by id (admin only). */
export async function adminDropshipperEmails(supabase: Client, ids: string[]): Promise<Record<string, string>> {
  const { data, error } = await supabase.rpc("admin_list_users").in("id", ids);
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as { id: string; email: string | null }[]).flatMap((u) => (u.email ? [[u.id, u.email]] : [])));
}

/** Adds an approved dropshipper. `existing` = the email already had a KMO
 *  account, so its own password still applies. */
export async function adminCreateDropshipper(
  supabase: Client,
  input: { fullName: string; email: string; phone: string; password: string; city: string; businessName: string },
): Promise<{ existing: boolean }> {
  const { data, error } = await supabase.functions.invoke("admin_create_dropshipper", { body: input });
  if (error) throw await functionError(error);
  return data as { existing: boolean };
}

export async function adminSetDropshipperStatus(
  supabase: Client,
  id: string,
  status: DropshipperStatus,
  adminNote?: string | null,
): Promise<void> {
  const patch: Record<string, unknown> = { status };
  if (adminNote !== undefined) patch.admin_note = adminNote;
  const { error } = await supabase.from(TABLE).update(patch as never).eq("id", id);
  if (error) throw error;
}

export interface PendingDropshipProduct {
  product_id: string;
  name: string;
  price: number;
  dropship_price: number;
  store_name: string;
  image_url: string | null;
  updated_at: string;
}

export async function adminListPendingDropshipProducts(supabase: Client): Promise<PendingDropshipProduct[]> {
  const { data, error } = await supabase.rpc("admin_dropship_pending" as never);
  if (error) throw error;
  return (data ?? []) as PendingDropshipProduct[];
}

/** Admin OK (or refusal) for a dropshippers-only product. An admin's write
 *  marks the row approved; refusing switches dropshipping off. */
export async function adminReviewDropshipProduct(supabase: Client, productId: string, approve: boolean): Promise<void> {
  const { error } = await supabase
    .from("product_dropship" as never)
    .update((approve ? { approved: true } : { enabled: false }) as never)
    .eq("product_id", productId);
  if (error) throw error;
}

// ---- dropship orders (phase 3) ----

export type DropshipOrderStatus = "awaiting_payment" | "pending" | "approved" | "rejected" | "cancelled";

export interface DropshipOrderItem {
  id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  variant_label: string | null;
  quantity: number;
  dropship_price: number;
  sell_price: number;
}

export interface DropshipOrder {
  id: string;
  order_number: string;
  dropshipper_id: string;
  customer_name: string;
  customer_phone: string;
  address_line: string;
  area: string | null;
  city: string;
  notes: string | null;
  payment_method: "cod" | "advance";
  status: DropshipOrderStatus;
  sale_amount: number;
  customer_delivery: number;
  cod_amount: number;
  cost_amount: number;
  delivery_fee: number;
  commission_rate: number;
  commission_amount: number;
  profit: number;
  admin_note: string | null;
  /** Name on the parcel: KMO, or the dropshipper's store (sender_name). */
  ship_as?: "kmo" | "store";
  sender_name?: string | null;
  /** karachimartonline.com/t/<track_code>: the customer's tracking page. */
  track_code?: string | null;
  /** "store": a customer ordered on the dropshipper's own store page. */
  source?: "dropshipper" | "store";
  payment_received_at: string | null;
  approved_at: string | null;
  created_at: string;
  dropship_order_items: DropshipOrderItem[];
}

export interface NewDropshipOrder {
  customer_name: string;
  customer_phone: string;
  address_line: string;
  area: string;
  city: string;
  notes: string;
  payment_method: "cod" | "advance";
  customer_delivery: number;
  items: { product_id: string; variant_id: string | null; quantity: number; sell_price: number }[];
}

export async function placeDropshipOrder(supabase: Client, order: NewDropshipOrder): Promise<{ id: string; order_number: string }> {
  const { data, error } = await supabase.rpc("place_dropship_order" as never, { p_order: order } as never);
  if (error) throw error;
  return data as { id: string; order_number: string };
}

export async function cancelDropshipOrder(supabase: Client, id: string): Promise<void> {
  const { error } = await supabase.rpc("cancel_dropship_order" as never, { p_id: id } as never);
  if (error) throw error;
}

const DS_ORDER_SELECT = "*, dropship_order_items(*)";

/** The signed-in dropshipper's orders (RLS: own only); admins get all. */
export async function listDropshipOrders(supabase: Client, opts: { status?: DropshipOrderStatus } = {}): Promise<DropshipOrder[]> {
  let q = supabase.from("dropship_orders" as never).select(DS_ORDER_SELECT).order("created_at", { ascending: false }).limit(300);
  if (opts.status) q = q.eq("status", opts.status);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as DropshipOrder[];
}

export async function getDropshipOrderProgress(
  supabase: Client,
  id: string,
): Promise<{ status: string; courier_tracking_id: string | null; courier_live_status: string | null }[]> {
  const { data, error } = await supabase.rpc("my_dropship_order_progress" as never, { p_id: id } as never);
  if (error) throw error;
  return (data ?? []) as { status: string; courier_tracking_id: string | null; courier_live_status: string | null }[];
}

/** Delivery fee and commission % that apply to this dropshipper. */
export async function getMyDropshipRates(
  supabase: Client,
  me: Pick<Dropshipper, "commission_rate" | "delivery_fee">,
): Promise<{ commissionRate: number; deliveryFee: number }> {
  const [{ data }, level] = await Promise.all([
    supabase
      .from("platform_settings")
      .select("dropship_commission_rate, dropship_delivery_fee" as "*")
      .eq("id", true)
      .maybeSingle(),
    getMyDropshipLevel(supabase).catch(() => null),
  ]);
  const s = (data ?? {}) as { dropship_commission_rate?: number; dropship_delivery_fee?: number };
  let commissionRate = Number(me.commission_rate ?? s.dropship_commission_rate ?? 0);
  let deliveryFee = Number(me.delivery_fee ?? s.dropship_delivery_fee ?? 0);
  // a better level lowers the commission and can make delivery free (the database does the same)
  const tier = level?.enabled ? level.level : null;
  if (tier?.commission_rate != null && Number(tier.commission_rate) < commissionRate) commissionRate = Number(tier.commission_rate);
  if (tier?.free_delivery) deliveryFee = 0;
  return { commissionRate, deliveryFee };
}

export async function adminMarkDropshipPaid(supabase: Client, id: string): Promise<void> {
  const { error } = await supabase.rpc("admin_mark_dropship_paid" as never, { p_id: id } as never);
  if (error) throw error;
}

export async function adminRejectDropshipOrder(supabase: Client, id: string, note: string | null): Promise<void> {
  const { error } = await supabase.rpc("admin_reject_dropship_order" as never, { p_id: id, p_note: note } as never);
  if (error) throw error;
}

export async function adminApproveDropshipOrder(supabase: Client, id: string): Promise<{ id: string; order_number: string }[]> {
  const { data, error } = await supabase.rpc("admin_approve_dropship_order" as never, { p_id: id } as never);
  if (error) throw error;
  return (data ?? []) as { id: string; order_number: string }[];
}

export async function adminSetDropshipperRates(
  supabase: Client,
  id: string,
  rates: { commission_rate: number | null; delivery_fee: number | null },
): Promise<void> {
  const { error } = await supabase.from(TABLE).update(rates as never).eq("id", id);
  if (error) throw error;
}

/** Order money worked out the same way the database does. */
export function dropshipOrderMoney(
  items: { quantity: number; dropship_price: number; sell_price: number }[],
  customerDelivery: number,
  rates: { commissionRate: number; deliveryFee: number },
  method: "cod" | "advance",
) {
  const sale = items.reduce((s, i) => s + i.sell_price * i.quantity, 0);
  const cost = items.reduce((s, i) => s + i.dropship_price * i.quantity, 0);
  const commission = Math.round(sale * rates.commissionRate) / 100;
  const profit = sale + customerDelivery - cost - rates.deliveryFee - commission;
  return {
    sale,
    cost,
    commission,
    deliveryFee: rates.deliveryFee,
    codAmount: method === "cod" ? sale + customerDelivery : 0,
    // advance: what the dropshipper sends KMO before the order moves
    payToKmo: cost + rates.deliveryFee + commission,
    profit,
  };
}

// ---- wallet and payouts (phase 4) ----

export interface DropshipWallet {
  balance: number;
  /** COD profit of approved orders still being delivered. */
  on_the_way: number;
  paid_out: number;
  next_payout: string;
  return_fee: number;
  monthly_fee: number;
  fee_starts: string | null;
}

export interface DropshipLedgerRow {
  id: string;
  amount: number;
  kind: "order" | "payout" | "fee" | "adjustment";
  note: string;
  created_at: string;
}

export interface DropshipBalance {
  dropshipper_id: string;
  full_name: string;
  business_name: string | null;
  phone: string;
  status: DropshipperStatus;
  payout_method: PayoutMethod | null;
  payout_account_title: string | null;
  payout_account_number: string | null;
  bank_name: string | null;
  balance: number;
  last_paid_at: string | null;
  next_payout: string;
}

export async function getMyDropshipWallet(supabase: Client): Promise<DropshipWallet> {
  const { data, error } = await supabase.rpc("my_dropship_wallet" as never);
  if (error) throw error;
  return data as unknown as DropshipWallet;
}

/** Wallet history, newest first (RLS: a dropshipper only ever gets their own). */
export async function listDropshipLedger(supabase: Client, dropshipperId: string): Promise<DropshipLedgerRow[]> {
  const { data, error } = await supabase
    .from("dropship_ledger" as never)
    .select("id, amount, kind, note, created_at")
    .eq("dropshipper_id", dropshipperId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as unknown as DropshipLedgerRow[];
}

export async function adminListDropshipBalances(supabase: Client): Promise<DropshipBalance[]> {
  const { data, error } = await supabase.rpc("admin_dropship_balances" as never);
  if (error) throw error;
  return (data ?? []) as DropshipBalance[];
}

/** Records a payout already sent. `amount` is the balance the admin saw. */
export async function adminPayDropshipper(supabase: Client, id: string, amount: number, reference: string | null): Promise<void> {
  const { error } = await supabase.rpc("admin_pay_dropshipper" as never, {
    p_dropshipper: id,
    p_amount: amount,
    p_reference: reference,
  } as never);
  if (error) throw error;
}

/** A correction: plus adds to the wallet, minus takes from it. */
export async function adminAdjustDropshipWallet(supabase: Client, id: string, amount: number, note: string): Promise<void> {
  const { error } = await supabase.rpc("admin_adjust_dropship_wallet" as never, {
    p_dropshipper: id,
    p_amount: amount,
    p_note: note,
  } as never);
  if (error) throw error;
}

// ---- the dropshipper's own store page ----

export const STORE_BASE_URL = "https://karachimartonline.com/s/";

/** Lowercase letters, numbers and dashes, 3–30 long. */
export function storeSlugFrom(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/g, "");
}
export const isStoreSlug = (s: string) => /^[a-z0-9]([a-z0-9-]{1,28}[a-z0-9])$/.test(s);

export async function updateMyStore(
  supabase: Client,
  userId: string,
  input: { store_slug: string; store_name: string; store_on: boolean },
): Promise<void> {
  const { error } = await supabase.from(TABLE).update(input as never).eq("id", userId);
  if (error) {
    if (error.code === "23505") throw new Error("This link is taken. Try another name.");
    throw error;
  }
}

export interface StoreItemRow {
  product_id: string;
  sell_price: number;
  /** null when the product is hidden from the website */
  products: { name: string } | null;
}

export async function listMyStoreItems(supabase: Client, userId: string): Promise<StoreItemRow[]> {
  const { data, error } = await supabase
    .from("dropship_store_items" as never)
    .select("product_id, sell_price, products(name)")
    .eq("dropshipper_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as StoreItemRow[];
}

export async function setStoreItem(supabase: Client, userId: string, productId: string, sellPrice: number): Promise<void> {
  const { error } = await supabase
    .from("dropship_store_items" as never)
    .upsert({ dropshipper_id: userId, product_id: productId, sell_price: sellPrice } as never, {
      onConflict: "dropshipper_id,product_id",
    });
  if (error) throw error;
}

export async function removeStoreItem(supabase: Client, userId: string, productId: string): Promise<void> {
  const { error } = await supabase
    .from("dropship_store_items" as never)
    .delete()
    .eq("dropshipper_id", userId)
    .eq("product_id", productId);
  if (error) throw error;
}

export interface StoreProduct {
  id: string;
  name: string;
  description: string | null;
  description_ur: string | null;
  price: number;
  stock_quantity: number | null;
  video_url: string | null;
  images: string[];
  variants: { id: string; option_name: string; option_value: string; stock_quantity: number | null }[];
}
export interface Store {
  name: string;
  slug: string;
  items: StoreProduct[];
}

/** A dropshipper's public store, or null when it is closed or missing. */
export async function getStore(supabase: Client, slug: string): Promise<Store | null> {
  const { data, error } = await supabase.rpc("dropship_store" as never, { p_slug: slug } as never);
  if (error) throw error;
  return data as Store | null;
}

export interface StoreOrderInput {
  customer_name: string;
  customer_phone: string;
  address_line: string;
  area: string;
  city: string;
  notes: string;
  items: { product_id: string; variant_id: string | null; quantity: number }[];
}

export async function placeStoreOrder(
  supabase: Client,
  slug: string,
  order: StoreOrderInput,
): Promise<{ order_number: string; total: number }> {
  const { data, error } = await supabase.rpc("place_store_order" as never, { p_slug: slug, p_order: order } as never);
  if (error) throw new Error(error.message);
  return data as { order_number: string; total: number };
}

// ---- what sells, collections, levels, leaderboard, tracking ----

export type DropshipListMode = "trending" | "profit" | "new" | "collection";
export interface DropshipListItem extends DropshipCatalogItem {
  /** pieces sold on KMO in the last 30 days */
  sold: number;
}

export async function listDropshipList(
  supabase: Client,
  mode: DropshipListMode,
  opts: { collection?: string; limit?: number } = {},
): Promise<DropshipListItem[]> {
  const { data, error } = await supabase.rpc("dropship_list" as never, {
    p_mode: mode,
    p_collection: opts.collection ?? null,
    p_limit: opts.limit ?? 60,
  } as never);
  if (error) throw error;
  return (data ?? []) as DropshipListItem[];
}

export interface DropshipCollection {
  id: string;
  name: string;
  emoji: string | null;
  sort_order: number;
  active: boolean;
}

/** Active collections (dropshippers), or all of them (admin). */
export async function listDropshipCollections(supabase: Client): Promise<DropshipCollection[]> {
  const { data, error } = await supabase
    .from("dropship_collections" as never)
    .select("id, name, emoji, sort_order, active")
    .order("sort_order")
    .order("created_at");
  if (error) throw error;
  return (data ?? []) as DropshipCollection[];
}

export async function adminSaveDropshipCollection(
  supabase: Client,
  c: Partial<DropshipCollection> & { name: string },
): Promise<void> {
  const row = { name: c.name, emoji: c.emoji ?? null, sort_order: c.sort_order ?? 0, active: c.active ?? true };
  const { error } = c.id
    ? await supabase.from("dropship_collections" as never).update(row as never).eq("id", c.id)
    : await supabase.from("dropship_collections" as never).insert(row as never);
  if (error) throw error;
}

export async function adminDeleteDropshipCollection(supabase: Client, id: string): Promise<void> {
  const { error } = await supabase.from("dropship_collections" as never).delete().eq("id", id);
  if (error) throw error;
}

export async function adminListCollectionProducts(supabase: Client, collectionId: string): Promise<{ product_id: string; name: string }[]> {
  const { data, error } = await supabase
    .from("dropship_collection_items" as never)
    .select("product_id, products(name)")
    .eq("collection_id", collectionId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as { product_id: string; products: { name: string } | null }[]).map((x) => ({
    product_id: x.product_id,
    name: x.products?.name ?? "Product",
  }));
}

export async function adminSetCollectionProduct(supabase: Client, collectionId: string, productId: string, inIt: boolean): Promise<void> {
  const { error } = inIt
    ? await supabase
        .from("dropship_collection_items" as never)
        .upsert({ collection_id: collectionId, product_id: productId } as never, { onConflict: "collection_id,product_id" })
    : await supabase.from("dropship_collection_items" as never).delete().eq("collection_id", collectionId).eq("product_id", productId);
  if (error) throw error;
}

export interface DropshipTier {
  name: string;
  min_sales: number;
  /** null: the normal commission */
  commission_rate: number | null;
  free_delivery: boolean;
}
export interface DropshipLevel {
  enabled: boolean;
  /** delivered sales, last 30 days */
  sales?: number;
  level?: DropshipTier | null;
  next?: DropshipTier | null;
  tiers?: DropshipTier[];
}

export async function getMyDropshipLevel(supabase: Client): Promise<DropshipLevel> {
  const { data, error } = await supabase.rpc("my_dropship_level" as never);
  if (error) throw error;
  return (data ?? { enabled: false }) as DropshipLevel;
}

export interface LeaderRow {
  rank: number;
  name: string;
  sales: number;
  order_count: number;
  is_me: boolean;
}

/** This week's (0) or last week's (1) top dropshippers. */
export async function dropshipLeaderboard(supabase: Client, weekOffset = 0): Promise<LeaderRow[]> {
  const { data, error } = await supabase.rpc("dropship_leaderboard" as never, { p_week_offset: weekOffset } as never);
  if (error) throw error;
  return (data ?? []) as LeaderRow[];
}

export async function setDropshipShipAs(supabase: Client, orderId: string, shipAs: "kmo" | "store"): Promise<void> {
  const { error } = await supabase.rpc("set_dropship_ship_as" as never, { p_id: orderId, p_ship_as: shipAs } as never);
  if (error) throw new Error(error.message);
}

export async function setMyShipAsDefault(supabase: Client, userId: string, shipAs: "kmo" | "store"): Promise<void> {
  const { error } = await supabase.from(TABLE).update({ ship_as_default: shipAs } as never).eq("id", userId);
  if (error) throw error;
}

export const TRACK_BASE_URL = "https://karachimartonline.com/t/";

export interface DropshipTracking {
  order_number: string;
  /** the dropshipper's store name, or null (sent as KMO) */
  from: string | null;
  status: DropshipOrderStatus;
  created_at: string;
  cod_amount: number;
  items: { name: string; option: string | null; quantity: number }[];
  parcels: { status: string; tracking_id: string | null; live_status: string | null; expected: string | null }[];
}

export async function getDropshipTracking(supabase: Client, code: string): Promise<DropshipTracking | null> {
  const { data, error } = await supabase.rpc("dropship_track" as never, { p_code: code } as never);
  if (error) throw error;
  return data as DropshipTracking | null;
}

export interface MyReferral {
  on: boolean;
  bonus: number;
  days: number;
  code: string;
  earned: number;
  people: { name: string; joined: string; approved: boolean; until: string }[];
}

/** Invite code, bonus rules and the people this dropshipper invited. */
export async function getMyReferral(supabase: Client): Promise<MyReferral | null> {
  const { data, error } = await supabase.rpc("my_dropship_referral" as never);
  if (error) throw error;
  return (data ?? null) as MyReferral | null;
}

// ---- delivery by city and weight ----

export interface DropshipDeliveryRate {
  id: string;
  city: string;
  /** The fee covers parcels up to this many kg. */
  base_kg: number;
  fee: number;
  /** Added for every started kg above base_kg; 0 = a fixed fee. */
  per_kg: number;
}

/** KMO's delivery rates for dropship orders. "Other" covers cities without their own row. */
export async function listDropshipDeliveryRates(supabase: Client): Promise<DropshipDeliveryRate[]> {
  const { data, error } = await supabase.from("dropship_delivery_rates" as never).select("id, city, base_kg, fee, per_kg");
  if (error) throw error;
  const rows = (data ?? []) as unknown as DropshipDeliveryRate[];
  const other = (r: DropshipDeliveryRate) => r.city.trim().toLowerCase() === "other";
  return rows.sort((a, b) => Number(other(a)) - Number(other(b)) || a.city.localeCompare(b.city));
}

export async function adminSaveDropshipDeliveryRate(
  supabase: Client,
  rate: Omit<DropshipDeliveryRate, "id"> & { id?: string },
): Promise<void> {
  const row = { city: rate.city.trim(), base_kg: rate.base_kg, fee: rate.fee, per_kg: rate.per_kg };
  const { error } = rate.id
    ? await supabase.from("dropship_delivery_rates" as never).update(row as never).eq("id", rate.id)
    : await supabase.from("dropship_delivery_rates" as never).insert(row as never);
  if (error) throw error;
}

export async function adminDeleteDropshipDeliveryRate(supabase: Client, id: string): Promise<void> {
  const { error } = await supabase.from("dropship_delivery_rates" as never).delete().eq("id", id);
  if (error) throw error;
}

/** The delivery KMO will charge the signed-in dropshipper for these items to this city (same rules as the order). */
export async function getMyDeliveryQuote(
  supabase: Client,
  city: string,
  items: { product_id: string; quantity: number }[],
): Promise<number> {
  const { data, error } = await supabase.rpc("my_dropship_delivery_quote" as never, {
    p_city: city,
    p_items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
  } as never);
  if (error) throw error;
  return Number(data ?? 0);
}

/** A rate in words, e.g. "Rs. 200 up to 1 kg, then Rs. 80 per extra kg". */
export function describeDeliveryRate(r: Pick<DropshipDeliveryRate, "base_kg" | "fee" | "per_kg">): string {
  const fee = `Rs. ${Math.round(Number(r.fee)).toLocaleString()}`;
  if (!(Number(r.per_kg) > 0)) return `${fee} per order`;
  return `${fee} up to ${Number(r.base_kg)} kg, then Rs. ${Math.round(Number(r.per_kg)).toLocaleString()} per extra kg`;
}
