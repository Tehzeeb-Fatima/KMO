import { useQuery } from "@tanstack/react-query";
import { dropshipLeaderboard, getDropshipProduct, getMyDropshipLevel, getMyDropshipper, listDropshipCollections, listMyStoreItems, getMyDropshipRates, getMyDropshipWallet, listDropshipOrders, type DropshipOrder, type DropshipOrderStatus } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { supabase } from "./supabase";

/* What the dropshipper side reads. The database never sends a store's name or
 * details here, so nothing on these pages can show who the vendor is. */

export function useMe() {
  const { user } = useAuth();
  return useQuery({ queryKey: ["my-dropshipper", user?.id], queryFn: () => getMyDropshipper(supabase, user!.id), enabled: !!user && !user.is_anonymous, staleTime: 5 * 60_000 });
}
export function useRates() {
  const { data: me } = useMe();
  return useQuery({ queryKey: ["my-dropship-rates", me?.commission_rate, me?.delivery_fee], queryFn: () => getMyDropshipRates(supabase, me!), enabled: !!me, staleTime: 5 * 60_000 });
}
export function useStoreItems() {
  const { user } = useAuth();
  return useQuery({ queryKey: ["my-store-items", user?.id], queryFn: () => listMyStoreItems(supabase, user!.id), enabled: !!user && !user.is_anonymous });
}
export const useLevel = () => useQuery({ queryKey: ["my-dropship-level"], queryFn: () => getMyDropshipLevel(supabase), staleTime: 10 * 60_000 });
export const useLeaderboard = (week = 0) => useQuery({ queryKey: ["dropship-leaderboard", week], queryFn: () => dropshipLeaderboard(supabase, week), staleTime: 5 * 60_000 });
export const useCollections = () => useQuery({ queryKey: ["dropship-collections"], queryFn: () => listDropshipCollections(supabase), staleTime: 30 * 60_000 });
/** Name on the parcel for a store/KMO choice. */
export const senderLabel = (shipAs: "kmo" | "store" | undefined, storeName: string | null | undefined) =>
  shipAs === "store" ? storeName || "Your store name" : "Karachi Mart Online";
export const useWallet = () => useQuery({ queryKey: ["my-dropship-wallet"], queryFn: () => getMyDropshipWallet(supabase) });
export const useDsOrders = () => useQuery({ queryKey: ["my-dropship-orders"], queryFn: () => listDropshipOrders(supabase) });
export const useDsProduct = (id: string) => useQuery({ queryKey: ["dropship-product", id], queryFn: () => getDropshipProduct(supabase, id) });

type Kind = "success" | "warning" | "info" | "danger" | "neutral";
export const DS_STATUS: Record<DropshipOrderStatus, { label: string; kind: Kind }> = {
  awaiting_payment: { label: "Send payment", kind: "warning" },
  pending: { label: "KMO is checking", kind: "warning" },
  approved: { label: "Accepted", kind: "success" },
  rejected: { label: "Not accepted", kind: "danger" },
  cancelled: { label: "Cancelled", kind: "neutral" },
};

/** What must reach KMO before an advance order moves. */
export const toPay = (o: DropshipOrder) => Number(o.cost_amount) + Number(o.delivery_fee) + Number(o.commission_amount);
export const canCancelDs = (o: DropshipOrder) => o.status === "awaiting_payment" || o.status === "pending";
