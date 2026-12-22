import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@kmo/shared/auth";
import { getMyDropshipper, listMyStoreItems } from "@kmo/shared/api";
import { supabase } from "./supabase";

/** The signed-in dropshipper's own row (store, parcel name, codes). */
export function useMe() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-dropshipper", user?.id],
    enabled: !!user,
    queryFn: () => getMyDropshipper(supabase, user!.id),
  });
}

export function useStoreItems() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["dropship-store-items", user?.id],
    enabled: !!user,
    queryFn: () => listMyStoreItems(supabase, user!.id),
  });
}

/** What the customer sees as sender on the parcel. */
export function senderLabel(shipAs: string | null | undefined, storeName: string | null | undefined): string {
  return shipAs === "store" && storeName ? storeName : "Karachi Mart Online";
}
