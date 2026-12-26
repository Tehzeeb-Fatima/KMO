import type { SupabaseClient } from "@supabase/supabase-js";

// KMO Bazaar Dash (/game) vouchers. The tables are not in the generated
// Database types yet, so this file uses an untyped client.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any>;

/** Game codes look like GAME-AB12CD. */
export function isGameCode(code: string): boolean {
  return /^GAME-[A-Z0-9]{6}$/i.test(code.trim());
}

export interface GameVoucherPreview {
  code: string;
  percent: number;
  min_order: number;
  status: "ok" | "used" | "expired";
}

/** Only finds the code if it belongs to the signed-in customer's email, or,
 * for a guest checkout, the email typed on the checkout page. */
export async function previewGameVoucher(
  supabase: Client,
  code: string,
  guestEmail?: string,
): Promise<GameVoucherPreview | null> {
  const { data, error } = await supabase.rpc("preview_game_voucher", {
    p_code: code.trim().toUpperCase(),
    p_email: guestEmail?.trim() || null,
  });
  if (error) throw error;
  const row = (data as GameVoucherPreview[] | null)?.[0];
  return row ? { ...row, percent: Number(row.percent), min_order: Number(row.min_order) } : null;
}

export interface AdminGamePlay {
  id: string;
  name: string;
  email: string;
  score: number | null;
  started_at: string;
  finished_at: string | null;
  share_id: string | null;
  voucher: {
    code: string;
    percent: number;
    min_order: number;
    expires_at: string;
    used_at: string | null;
    orders: {
      id: string;
      order_number: string;
      total: number;
      game_discount_amount: number;
      created_at: string;
      products: { name: string; quantity: number; unit_price: number }[];
    }[];
  } | null;
}

/** Admin: every game played, its code, and the orders + products the code was used on. */
export async function adminListGamePlays(supabase: Client): Promise<AdminGamePlay[]> {
  const { data, error } = await supabase.rpc("admin_game_plays");
  if (error) throw error;
  return (data as AdminGamePlay[] | null) ?? [];
}

/** Admin: delete game records. Plays whose code was used on an order are kept.
 * Returns how many were deleted. */
export async function adminDeleteGamePlays(supabase: Client, ids: string[]): Promise<number> {
  const { data, error } = await supabase.rpc("admin_delete_game_plays", { p_ids: ids });
  if (error) throw error;
  return Number(data ?? 0);
}

export interface AdminGameStats {
  /** First page view ever counted; null until tracking has recorded one. */
  tracking_since: string | null;
  visitors: number;
  shared: number;
  shop_clicks: number;
  players: number;
  games: number;
  finished: number;
  avg_score: number | null;
  best_score: number | null;
  codes_won: number;
  codes_used: number;
}

/** Admin: /game page visits, games and codes in the last `hours` hours. */
export async function adminGameStats(supabase: Client, hours: number): Promise<AdminGameStats> {
  const { data, error } = await supabase.rpc("admin_game_stats", { p_hours: hours });
  if (error) throw error;
  return data as AdminGameStats;
}
