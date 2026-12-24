import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminListGamePlays, type AdminGamePlay } from "@kmo/shared/api";
import { supabase } from "../lib/supabase";

type Filter = "all" | "won" | "used" | "unused";

function status(p: AdminGamePlay): { label: string; cls: string } {
  if (!p.finished_at) return { label: "Did not finish", cls: "bg-surface-alt text-muted" };
  if (!p.voucher) return { label: "No code (under 120)", cls: "bg-surface-alt text-muted" };
  if (p.voucher.used_at) return { label: "Used", cls: "bg-success/15 text-success" };
  if (new Date(p.voucher.expires_at) < new Date()) return { label: "Expired", cls: "bg-danger/10 text-danger" };
  return { label: "Not used yet", cls: "bg-warning/15 text-warning" };
}

const rs = (n: number) => `Rs.${Math.round(Number(n)).toLocaleString()}`;
const when = (d: string) => new Date(d).toLocaleString();

/** KMO Bazaar Dash: every player, their score, the code they won and where it was used. */
export function GameVouchersPage() {
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-game-plays"],
    queryFn: () => adminListGamePlays(supabase),
  });

  const plays = data ?? [];
  const stats = useMemo(() => {
    const won = plays.filter((p) => p.voucher);
    const used = won.filter((p) => p.voucher!.used_at);
    const given = used.reduce(
      (s, p) => s + p.voucher!.orders.reduce((a, o) => a + Number(o.game_discount_amount), 0),
      0,
    );
    return { players: plays.length, won: won.length, used: used.length, given };
  }, [plays]);

  const shown = plays.filter((p) => {
    if (filter === "won" && !p.voucher) return false;
    if (filter === "used" && !p.voucher?.used_at) return false;
    if (filter === "unused" && (!p.voucher || p.voucher.used_at)) return false;
    const s = q.trim().toLowerCase();
    return !s || p.name.toLowerCase().includes(s) || p.email.toLowerCase().includes(s) || (p.voucher?.code.toLowerCase().includes(s) ?? false);
  });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] text-muted">
        Players of KMO Bazaar Dash (karachimartonline.com/game). Unlimited games; one code per email (a better score raises its %). 120–240 = 5% · 241–260 = 10% ·
        261–290 = 15% · 291+ = 17%. A code works once, for the same email, on Rs.2,500+ of products. KMO pays the discount.
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Players", stats.players.toLocaleString()],
          ["Codes won", stats.won.toLocaleString()],
          ["Codes used", stats.used.toLocaleString()],
          ["Discount given", rs(stats.given)],
        ].map(([k, v]) => (
          <div key={k} className="flex flex-col gap-1 rounded-xl border border-border bg-surface p-4">
            <span className="text-[11.5px] font-semibold text-muted">{k}</span>
            <span className="text-[24px] font-bold text-ink-dark">{v}</span>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
          {(
            [
              ["all", "All"],
              ["won", "Won a code"],
              ["used", "Code used"],
              ["unused", "Code not used"],
            ] as [Filter, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setFilter(k)}
              className={`rounded-full px-3 py-1 text-[12px] font-bold ${filter === k ? "bg-accent text-white" : "border border-border text-ink"}`}
            >
              {label}
            </button>
          ))}
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, email or code"
            className="ml-auto min-w-[220px] rounded-lg border border-border bg-surface px-3 py-1.5 text-[13px]"
          />
        </div>

        {isLoading ? (
          <p className="px-5 py-6 text-[13px] text-muted">Loading…</p>
        ) : error ? (
          <p className="px-5 py-6 text-[13px] text-danger">{(error as Error).message}</p>
        ) : shown.length === 0 ? (
          <p className="px-5 py-6 text-[13px] text-muted">No games yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {shown.map((p) => {
              const st = status(p);
              return (
                <div key={p.id} className="flex flex-col gap-2 px-5 py-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="text-[14px] font-bold text-ink-dark">{p.name}</span>
                    <span className="text-[13px] text-muted">{p.email}</span>
                    <span className="text-[13px] font-bold text-primary">Score {p.score ?? "–"}</span>
                    {p.voucher ? (
                      <span className="font-mono text-[13px] font-bold">
                        {p.voucher.code} · {Number(p.voucher.percent)}% off
                      </span>
                    ) : null}
                    <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-bold ${st.cls}`}>{st.label}</span>
                    <span className="ml-auto text-[12px] text-muted">Played {when(p.started_at)}</span>
                  </div>
                  {p.voucher?.orders.map((o) => (
                    <div key={o.id} className="rounded-lg bg-surface-alt px-3 py-2 text-[12.5px]">
                      <div className="flex flex-wrap gap-x-4">
                        <span className="font-bold">Order #{o.order_number}</span>
                        <span>Discount {rs(o.game_discount_amount)}</span>
                        <span>Paid {rs(o.total)}</span>
                        <span className="text-muted">{when(o.created_at)}</span>
                      </div>
                      <ul className="mt-1 list-disc pl-5 text-ink">
                        {o.products.map((it, i) => (
                          <li key={i}>
                            {it.name} × {it.quantity} ({rs(it.unit_price)} each)
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
