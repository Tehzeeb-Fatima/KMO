import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  countUnreadNotifications,
  getMyVendor,
  getPlatformSettings,
  listCategories,
  listDropshipProductIds,
  listVendorOrders,
  RETURN_STATUS_LABEL,
  type VendorOrderRow,
} from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { ORDER_STATUS_META } from "@kmo/shared/lib/order-status";
import type { OrderStatus } from "@kmo/shared/types";
import { supabase } from "./supabase";

/* What the store side of the app reads. Every read is limited to the
 * signed-in store by the database's own rules. */

export function useVendor() {
  const { user } = useAuth();
  return useQuery({ queryKey: ["my-vendor", user?.id], queryFn: () => getMyVendor(supabase), enabled: !!user, staleTime: 5 * 60_000 });
}

export function useVendorOrders() {
  const { data: v } = useVendor();
  return useQuery({ queryKey: ["vendor-orders", v?.id], queryFn: () => listVendorOrders(supabase, v!.id), enabled: !!v });
}

export const useLiveSettings = () =>
  useQuery({
    queryKey: ["live-settings"],
    queryFn: () => getPlatformSettings(supabase),
    staleTime: 30 * 60_000,
    // the saved level texts carry a stray letter before each dot
    select: (s) => {
      const b = s?.vendor_tier_benefits;
      if (!b) return s;
      const tidy = (x: string) => x?.replace(/\u00c2\u00b7/g, "·");
      return { ...s, vendor_tier_benefits: { bronze: tidy(b.bronze), silver: tidy(b.silver), gold: tidy(b.gold) } };
    },
  });
export const useAllCategories = () => useQuery({ queryKey: ["all-categories"], queryFn: () => listCategories(supabase), staleTime: 60 * 60_000 });
export const useUnread = () => {
  const { user } = useAuth();
  return useQuery({ queryKey: ["notifications", "count", user?.id], queryFn: () => countUnreadNotifications(supabase), enabled: !!user && !user.is_anonymous }).data ?? 0;
};

// The list needs far less than the edit page: no descriptions or SEO text.
const LIST =
  "id, name, slug, price, compare_at_price, stock_quantity, low_stock_threshold, status, category_id, created_at, product_images(id, url, sort_order, variant_id), product_variants(id, option_name, option_value, stock_quantity)";
export interface MyProduct {
  id: string;
  name: string;
  slug: string;
  price: number;
  compare_at_price: number | null;
  stock_quantity: number | null;
  low_stock_threshold: number;
  status: "draft" | "pending" | "published" | "archived";
  category_id: string | null;
  created_at: string;
  product_images: { id: string; url: string; sort_order: number; variant_id: string | null }[];
  product_variants: { id: string; option_name: string; option_value: string; stock_quantity: number | null }[];
}

export function useMyProducts() {
  const { data: v } = useVendor();
  return useQuery({
    queryKey: ["my-products", v?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select(LIST).eq("vendor_id", v!.id).order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as MyProduct[];
    },
    enabled: !!v,
    staleTime: 2 * 60_000,
  });
}

export const isLow = (p: MyProduct) => p.status !== "archived" && p.stock_quantity !== null && p.stock_quantity <= (p.low_stock_threshold ?? 0);

export const useDropshipIds = () => useQuery({ queryKey: ["my-dropship-ids"], queryFn: () => listDropshipProductIds(supabase), staleTime: 5 * 60_000 }).data;

/** Photos for the things in some orders: the exact colour's photo when there is one. */
export function useItemPhotos(orders: { order_items: { product_id: string | null; variant_id?: string | null }[] }[]) {
  const ids = [...new Set(orders.flatMap((o) => o.order_items.flatMap((i) => (i.product_id ? [i.product_id] : []))))].sort();
  const { data } = useQuery({
    queryKey: ["item-photos", ids.join()],
    queryFn: async () => {
      const { data, error } = await supabase.from("product_images").select("product_id, variant_id, url, sort_order").in("product_id", ids).order("sort_order");
      if (error) throw error;
      return data;
    },
    enabled: ids.length > 0,
    staleTime: 60 * 60_000,
    placeholderData: (old) => old,
  });
  return (i?: { product_id: string | null; variant_id?: string | null }) =>
    (i?.variant_id && data?.find((x) => x.variant_id === i.variant_id)?.url) || data?.find((x) => x.product_id === i?.product_id)?.url;
}

/** Where an order stands for the store: which list it is in and what to do next. */
export type Bucket = "new" | "pack" | "packed" | "way" | "done" | "off";
const BUCKET: Record<OrderStatus, Bucket> = {
  pending: "new",
  confirmed: "pack",
  processing: "pack",
  ready_to_ship: "packed",
  shipped: "way",
  out_for_delivery: "way",
  delivered: "done",
  cancelled: "off",
  returned: "off",
};
export const bucketOf = (o: VendorOrderRow): Bucket => BUCKET[o.status];
export const canBook = (o: VendorOrderRow) => ["pack", "packed"].includes(bucketOf(o)) && ["not_requested", "rejected"].includes(o.courier_booking_status);
export const isKmo = (o: VendorOrderRow) => !!(o as { dropship_order_id?: string | null }).dropship_order_id;
/** A KMO (dropship) order's account holder is KMO, so only the delivery name is shown. */
export const buyer = (o: VendorOrderRow) => o.ship_name || (isKmo(o) ? "KMO order" : o.profiles?.full_name) || "Customer";

type Kind = "success" | "warning" | "info" | "danger";
export function orderTag(o: VendorOrderRow): { label: string; kind: Kind } {
  const r = o.returns?.[0];
  if (r) return { label: RETURN_STATUS_LABEL[r.status] ?? "Return", kind: "warning" };
  if (["new", "pack", "packed"].includes(bucketOf(o))) {
    if (o.courier_booking_status === "pending_review") return { label: "KMO is booking", kind: "info" };
    if (o.courier_booking_status === "booked") return { label: "Courier booked", kind: "info" };
    if (o.courier_booking_status === "rejected") return { label: "Booking rejected", kind: "danger" };
  }
  const m = ORDER_STATUS_META[o.status];
  return { label: m.label, kind: m.variant as Kind };
}

export function useRefreshOrders() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["vendor-orders"] });
}
