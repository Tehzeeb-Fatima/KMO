import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { dropshipLeaderboard, getMyDropshipLevel } from "@kmo/shared/api";
import { supabase } from "../lib/supabase";
import { rs } from "../lib/format";

const card = "flex flex-col gap-3 rounded-xl border border-border bg-surface p-5";
const MEDAL = ["🥇", "🥈", "🥉"];

/** Levels (Bronze, Silver, Gold) and the weekly top sellers. */
export function RewardsPage() {
  const level = useQuery({ queryKey: ["dropship-level"], queryFn: () => getMyDropshipLevel(supabase) });
  const [week, setWeek] = useState(0);
  const board = useQuery({ queryKey: ["dropship-leaderboard", week], queryFn: () => dropshipLeaderboard(supabase, week) });
  const prize = useQuery({
    queryKey: ["dropship-weekly-prize"],
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("platform_settings").select("dropship_weekly_prize" as "*").eq("id", true).maybeSingle();
      return ((data ?? {}) as { dropship_weekly_prize?: string | null }).dropship_weekly_prize?.trim() || null;
    },
  });
  const L = level.data;
  const sales = Number(L?.sales ?? 0);
  const next = L?.next;
  const pct = next ? Math.min(100, Math.round((sales / Math.max(1, Number(next.min_sales))) * 100)) : 100;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={card}>
        <p className="text-[15px] font-bold text-ink-dark">Your level</p>
        {level.isLoading ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : !L?.enabled ? (
          <p className="text-[13px] text-muted">Levels will start soon. Keep selling: delivered sales count.</p>
        ) : (
          <>
            <p className="text-[26px] font-extrabold text-primary">{L.level?.name ?? "—"}</p>
            <p className="text-[13px] text-muted">Delivered sales in the last 30 days: {rs(sales)}</p>
            {next ? (
              <>
                <div className="h-2.5 overflow-hidden rounded-full bg-surface-alt">
                  <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-[13px] text-ink">
                  Sell {rs(Math.max(0, Number(next.min_sales) - sales))} more to reach <b>{next.name}</b>
                </p>
              </>
            ) : (
              <p className="text-[13px] text-success">You are at the top level.</p>
            )}
            <div className="flex flex-col gap-1 border-t border-border pt-3">
              {(L.tiers ?? []).map((x) => (
                <div key={x.name} className="flex justify-between text-[13px]">
                  <span className={x.name === L.level?.name ? "font-bold text-primary" : "text-ink"}>
                    {x.name} · {rs(x.min_sales)}+
                  </span>
                  <span className="text-muted">
                    {[x.commission_rate != null ? `${x.commission_rate}% commission` : null, x.free_delivery ? "Free delivery" : null].filter(Boolean).join(", ") || "—"}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <div className={card}>
        <div className="flex items-center gap-2">
          <p className="mr-auto text-[15px] font-bold text-ink-dark">Top sellers</p>
          {[0, 1].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setWeek(w)}
              className={`rounded-full px-3 py-1 text-[12px] font-bold ${week === w ? "bg-primary text-white" : "border border-border text-ink"}`}
            >
              {w === 0 ? "This week" : "Last week"}
            </button>
          ))}
        </div>
        {prize.data ? <p className="rounded-lg bg-surface-alt px-3 py-2 text-[13px]">🏆 This week's prize: {prize.data}</p> : null}
        {board.isLoading ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : !board.data?.length ? (
          <p className="text-[13px] text-muted">{week === 0 ? "No sales yet this week. Be the first!" : "No sales last week."}</p>
        ) : (
          board.data.map((r) => (
            <div key={r.rank} className={`flex items-center gap-3 rounded-lg px-2 py-1.5 text-[13px] ${r.is_me ? "bg-surface-alt font-bold" : ""}`}>
              <span className="w-7">{MEDAL[r.rank - 1] ?? `#${r.rank}`}</span>
              <span className="flex-1">
                {r.name}
                {r.is_me ? " (you)" : ""}
              </span>
              <span className="text-muted">{r.order_count} orders</span>
              <span className="w-24 text-right">{rs(r.sales)}</span>
            </div>
          ))
        )}
        <p className="text-[12px] text-muted">Orders KMO accepts count. Week starts Monday.</p>
      </div>
    </div>
  );
}
