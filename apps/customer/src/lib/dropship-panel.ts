import { useQuery } from "@tanstack/react-query";
import { getMyDropshipper } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { supabase } from "@/lib/supabase";

// Unset until the dropship portal is live: dropshippers then stay on the shop.
export const DROPSHIP_URL = process.env.NEXT_PUBLIC_DROPSHIP_URL;

/** The dropship panel's address for a dropshipper, or null. Their role is
 *  "customer" (they can shop too), so they are found by their dropshipper record. */
export async function dropshipPanelFor(userId: string): Promise<string | null> {
  if (!DROPSHIP_URL) return null;
  const me = await getMyDropshipper(supabase, userId).catch(() => null);
  return me?.status === "approved" || me?.status === "pending" ? DROPSHIP_URL : null;
}

export function useDropshipPanel(): string | null {
  const { user, profile } = useAuth();
  const { data } = useQuery({
    queryKey: ["dropship-panel", user?.id],
    queryFn: () => dropshipPanelFor(user!.id),
    enabled: !!DROPSHIP_URL && !!user && !user.is_anonymous && profile?.role === "customer",
    staleTime: Infinity,
  });
  return data ?? null;
}
