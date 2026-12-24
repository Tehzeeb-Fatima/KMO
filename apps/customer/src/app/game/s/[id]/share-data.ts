// A shared KMO Bazaar Dash score. Read through game_share(), which returns the
// player's first name and score only (never the email); the score was worked
// out on the server, so a share link can't show a made-up number.
export type SharedScore = { first_name: string; score: number };

export async function getSharedScore(id: string): Promise<SharedScore | null> {
  if (!/^[a-z0-9]{10}$/.test(id)) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/game_share`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_share: id }),
      next: { revalidate: 86400 },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as SharedScore[];
    const r = rows[0];
    return r ? { ...r, first_name: r.first_name?.trim() || "A KMO shopper" } : null;
  } catch {
    return null;
  }
}

export function rankFor(score: number): string {
  if (score >= 250) return "Karachi Shopping Legend";
  if (score >= 160) return "Tariq Road Pro";
  if (score >= 80) return "Bahadurabad Bargainer";
  return "Saddar Rookie";
}
