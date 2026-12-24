import { withVendorContacts } from "./vendors";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, OrderStatus, PaymentMethod, ReturnStatus } from "../types";
import { functionError } from "./function-error";

type Client = SupabaseClient<Database>;
type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
type OrderItemRow = Database["public"]["Tables"]["order_items"]["Row"];

export interface OrderReturn {
  id: string;
  order_item_id: string | null;
  status: ReturnStatus;
  reason: string;
  photos: string[];
  created_at: string;
}

/** What the customer and the team see once a return has been asked for. */
export const RETURN_STATUS_LABEL: Record<string, string> = {
  requested: "Return requested",
  approved: "Return approved",
  rejected: "Return rejected",
  processing: "Return processing",
  resolved: "Return resolved",
};

export interface OrderWithItems extends OrderRow {
  returns?: OrderReturn[];
  order_items: OrderItemRow[];
  vendors: { store_name: string } | null;
}

export interface PlaceOrderInput {
  addressId: string;
  paymentMethod: PaymentMethod;
  couponCode?: string;
  /** KMO Bazaar Dash voucher (GAME-XXXXXX), one use, for the email that played. */
  gameCode?: string;
  /** Loyalty points to spend; place_order caps it to the allowed share. */
  /** Rupees to pay from the KMO wallet (server caps it at balance and order total). */
  walletAmount?: number;
  /** "founder" = Hand Deliver By the Founder (Karachi only, admin-set fee). */
  deliveryMethod?: "standard" | "founder";
}

export interface PlaceOrderResult {
  orders: { id: string; order_number: string; vendor_id: string; total: number }[];
}

/** Calls the `place_order` Edge Function, which validates stock, creates one
 * order per vendor represented in the cart, decrements stock, and clears the cart. */
export async function placeOrder(
  supabase: Client,
  input: PlaceOrderInput,
): Promise<PlaceOrderResult> {
  const { data, error } = await supabase.functions.invoke("place_order", {
    body: {
      address_id: input.addressId,
      payment_method: input.paymentMethod,
      coupon_code: input.couponCode || undefined,
      game_code: input.gameCode || undefined,
      wallet_amount: input.walletAmount || undefined,
      delivery_method: input.deliveryMethod === "founder" ? "founder" : undefined,
    },
  });
  if (error) throw await functionError(error);
  return data as PlaceOrderResult;
}

const ORDER_WITH_ITEMS_SELECT = "*, order_items(*), vendors(store_name), returns(id, order_item_id, status, reason, photos, created_at)";

export async function listMyOrders(supabase: Client): Promise<OrderWithItems[]> {
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_WITH_ITEMS_SELECT)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as unknown as OrderWithItems[];
}

export async function getOrderById(
  supabase: Client,
  id: string,
): Promise<OrderWithItems | null> {
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_WITH_ITEMS_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as OrderWithItems | null;
}

export async function listOrdersByCheckoutGroup(
  supabase: Client,
  checkoutGroup: string,
): Promise<OrderWithItems[]> {
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_WITH_ITEMS_SELECT)
    .eq("checkout_group", checkoutGroup);
  if (error) throw error;
  return data as unknown as OrderWithItems[];
}

export interface VendorOrderRow extends OrderWithItems {
  profiles: { full_name: string | null } | null;
}

/** Vendor's own orders, newest first. */
export async function listVendorOrders(
  supabase: Client,
  vendorId: string,
  status?: OrderStatus,
): Promise<VendorOrderRow[]> {
  let query = supabase
    .from("orders")
    .select("*, order_items(*), vendors(store_name), profiles(full_name), returns(id, order_item_id, status, reason, photos, created_at)")
    .eq("vendor_id", vendorId)
    .order("created_at", { ascending: false });
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) throw error;
  return data as unknown as VendorOrderRow[];
}

export interface AdminOrderRow extends OrderRow {
  /** null = waiting for KMO's approval; the vendor can't see it yet. */
  admin_approved_at?: string | null;
  returns?: OrderReturn[];
  order_items: OrderItemRow[];
  vendors: { store_name: string; owner_id: string; phone: string | null } | null;
  profiles: { full_name: string | null } | null;
}

/** All orders platform-wide, for the admin Orders list. */
export async function listAllOrders(supabase: Client): Promise<AdminOrderRow[]> {
  const { data, error } = await supabase
    .from("orders")
    .select("*, order_items(*), vendors(store_name, owner_id, phone), profiles(full_name), returns(id, order_item_id, status, reason, photos, created_at)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const rows = data as unknown as AdminOrderRow[];
  const ids = [...new Set(rows.map((r) => r.vendor_id).filter(Boolean))] as string[];
  const contacts = await withVendorContacts(supabase, ids.map((id) => ({ id, phone: null as string | null })));
  const phone = new Map(contacts.map((c) => [c.id, c.phone]));
  return rows.map((r) => (r.vendors ? { ...r, vendors: { ...r.vendors, phone: phone.get(r.vendor_id as string) ?? r.vendors.phone } } : r));
}

export async function updateOrderStatus(
  supabase: Client,
  orderId: string,
  status: OrderStatus,
): Promise<OrderRow> {
  const { data, error } = await supabase
    .from("orders")
    .update({ status })
    .eq("id", orderId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export interface DeletedOrderRow {
  id: string;
  order_number: string;
  total: number;
  ship_name: string | null;
  store_name: string | null;
  created_at: string;
  deleted_at: string;
}

/** Admin only: cancels the order (refunding wallet and points), returns its stock and hides it everywhere. */
export async function softDeleteOrder(supabase: Client, id: string): Promise<void> {
  const { error } = await supabase.rpc("admin_soft_delete_order" as never, { p_order: id } as never);
  if (error) throw error;
}

/** Brings a deleted order back, as cancelled. */
export async function restoreOrder(supabase: Client, id: string): Promise<void> {
  const { error } = await supabase.rpc("admin_restore_order" as never, { p_order: id } as never);
  if (error) throw error;
}

export async function listDeletedOrders(supabase: Client): Promise<DeletedOrderRow[]> {
  const { data, error } = await supabase.rpc("admin_deleted_orders" as never);
  if (error) throw error;
  return data as unknown as DeletedOrderRow[];
}

/** Admin/orders staff: approve orders so their vendors see them (and get notified). Returns how many were approved. */
export async function approveOrders(supabase: Client, ids: string[]): Promise<number> {
  const { data, error } = await supabase.rpc("admin_approve_orders" as never, { p_ids: ids } as never);
  if (error) throw error;
  return Number(data ?? 0);
}

/** Whether new orders wait for KMO's approval before reaching vendors. */
export async function getOrdersNeedApproval(supabase: Client): Promise<boolean> {
  const { data, error } = await supabase.from("platform_settings").select("orders_need_approval" as "*").eq("id", true).maybeSingle();
  if (error) throw error;
  return (data as { orders_need_approval?: boolean } | null)?.orders_need_approval !== false;
}

export async function setOrdersNeedApproval(supabase: Client, on: boolean): Promise<void> {
  const { error } = await supabase.from("platform_settings").update({ orders_need_approval: on } as never).eq("id", true);
  if (error) throw error;
}
