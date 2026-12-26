import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminDeleteGamePlays, adminGameStats, adminListGamePlays, type AdminGamePlay } from "@kmo/shared/api";
import { supabase } from "../lib/supabase";

type Filter = "all" | "won" | "used" | "unused";

function status(p: AdminGamePlay): { label: string; cls: string } {
  if (!p.finished_at) return { label: "Did not finish", cls: "bg-surface-alt text-muted" };
  if (!p.voucher) return { label: "No code (under 110)", cls: "bg-surface-alt text-muted" };
  if (p.voucher.used_at) return { label: "Used", cls: "bg-success/15 text-success" };
  if (new Date(p.voucher.expires_at) < new Date()) return { label: "Expired", cls: "bg-danger/10 text-danger" };
  return { label: "Not used yet", cls: "bg-warning/15 text-warning" };
}

const rs = (n: number) => `Rs.${Math.round(Number(n)).toLocaleString()}`;
const when = (d: string) => new Date(d).toLocaleString();

const PERIODS: [number, string][] = [
  [24, "Last 24 hours"],
  [168, "7 days"],
  [720, "30 days"],
];

/** Page visits, games and codes for a period. */
function GameStats() {
  const [hours, setHours] = useState(24);
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-game-stats", hours],
    queryFn: () => adminGameStats(supabase, hours),
  });
  const n = (v: number | null | undefined) => (v == null ? "–" : Number(v).toLocaleString());
  const cards: [string, string][] = [
    ["Page visitors", n(data?.visitors)],
    ["Players", n(data?.players)],
    ["Games started", n(data?.games)],
    ["Games finished", n(data?.finished)],
    ["Average score", n(data?.avg_score)],
    ["Best score", n(data?.best_score)],
    ["New codes", n(data?.codes_won)],
    ["Codes used", n(data?.codes_used)],
    ["Shared score", n(data?.shared)],
    ["Went to shop", n(data?.shop_clicks)],
  ];
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[14px] font-bold text-ink-dark">Game analytics</span>
        {PERIODS.map(([h, label]) => (
          <button
            key={h}
            onClick={() => setHours(h)}
            className={`rounded-full px-3 py-1 text-[12px] font-bold ${hours === h ? "bg-accent text-white" : "border border-border text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {error ? (
        <p className="text-[13px] text-danger">Could not load analytics: {(error as Error).message}</p>
      ) : (
        <div className={`grid grid-cols-2 gap-3 sm:grid-cols-5 ${isLoading ? "opacity-50" : ""}`}>
          {cards.map(([k, v]) => (
            <div key={k} className="flex flex-col">
              <span className="text-[11.5px] font-semibold text-muted">{k}</span>
              <span className="text-[20px] font-bold text-ink-dark">{v}</span>
            </div>
          ))}
        </div>
      )}
      {data ? (
        <p className="text-[12px] text-muted">
          {data.tracking_since
            ? `Page visitors, shares and shop clicks are counted since ${when(data.tracking_since)}.`
            : "No page visits counted yet."}
        </p>
      ) : null}
    </div>
  );
}

/** KMO Bazaar Dash: every player, their score, the code they won and where it was used. */
export function GameVouchersPage() {
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-game-plays"],
    queryFn: () => adminListGamePlays(supabase),
  });
  const qc = useQueryClient();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState<string | null>(null);
  const del = useMutation({
    mutationFn: (ids: string[]) => adminDeleteGamePlays(supabase, ids),
    onSuccess: (n, ids) => {
      setPicked(new Set());
      setNote(
        n < ids.length
          ? `${n} deleted. ${ids.length - n} kept because their code was used on an order.`
          : `${n} deleted.`,
      );
      qc.invalidateQueries({ queryKey: ["admin-game-plays"] });
    },
    onError: (e) => setNote((e as Error).message),
  });
  const ask = (ids: string[]) => {
    if (!ids.length) return;
    if (window.confirm(ids.length === 1 ? "Delete this game record?" : `Delete ${ids.length} game records?`)) del.mutate(ids);
  };
  const toggle = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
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
        Players of KMO Bazaar Dash (karachimartonline.com/game). Unlimited games; one code per email (a better score raises its %). 110–150 = 5% · 151–260 = 10% ·
        261–290 = 15% · 291+ = 17%. A code works once, for the same email, on Rs.2,500+ of products. KMO pays the discount.
      </p>

      <GameStats />

      <p className="text-[12px] font-bold text-muted">All time</p>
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
          {shown.length ? (
            <label className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
              <input
                type="checkbox"
                checked={shown.every((p) => picked.has(p.id))}
                onChange={(e) => setPicked(e.target.checked ? new Set(shown.map((p) => p.id)) : new Set())}
              />
              Select all
            </label>
          ) : null}
          {picked.size ? (
            <button
              onClick={() => ask([...picked])}
              disabled={del.isPending}
              className="rounded-full bg-danger px-3 py-1 text-[12px] font-bold text-white disabled:opacity-60"
            >
              Delete selected ({picked.size})
            </button>
          ) : null}
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, email or code"
            className="ml-auto min-w-[220px] rounded-lg border border-border bg-surface px-3 py-1.5 text-[13px]"
          />
        </div>

        {note ? <p className="border-b border-border px-5 py-2 text-[12.5px] font-semibold text-primary">{note}</p> : null}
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
                    <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} aria-label="Select" />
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
                    {p.voucher?.used_at ? null : (
                      <button
                        onClick={() => ask([p.id])}
                        disabled={del.isPending}
                        className="text-[12px] font-bold text-danger underline disabled:opacity-60"
                      >
                        Delete
                      </button>
                    )}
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
