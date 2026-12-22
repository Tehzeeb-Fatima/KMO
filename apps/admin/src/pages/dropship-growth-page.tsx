import { DropshipDeliveryRates } from "../components/dropship-delivery-rates";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminDeleteDropshipCollection,
  adminListCollectionProducts,
  adminSaveDropshipCollection,
  adminSetCollectionProduct,
  dropshipLeaderboard,
  listDropshipCollections,
  type DropshipTier,
} from "@kmo/shared/api";
import { supabase } from "../lib/supabase";

const box = "rounded-xl border border-border bg-surface p-4";
const input = "rounded-lg border border-border bg-background px-3 py-2 text-sm";
const btn = "rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";

type GrowthSettings = {
  dropship_tiers_enabled: boolean;
  dropship_tiers: DropshipTier[];
  dropship_weekly_prize: string | null;
  dropship_referral_on: boolean;
  dropship_referral_bonus: number;
  dropship_referral_days: number;
};

function LevelsBox() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["dropship-growth-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_settings")
        .select("dropship_tiers_enabled, dropship_tiers, dropship_weekly_prize, dropship_referral_on, dropship_referral_bonus, dropship_referral_days" as never)
        .eq("id", true)
        .single();
      if (error) throw error;
      return data as unknown as GrowthSettings;
    },
  });
  const [s, setS] = useState<GrowthSettings | null>(null);
  useEffect(() => {
    if (q.data) setS({ ...q.data, dropship_tiers: q.data.dropship_tiers ?? [] });
  }, [q.data]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("platform_settings")
        .update({ ...s, updated_at: new Date().toISOString() } as never)
        .eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dropship-growth-settings"] }),
  });

  if (q.isLoading || !s) return <div className={box}>Loading…</div>;
  if (q.error) return <div className={box}>Could not load. Is the growth update applied to the database?</div>;

  const setTier = (i: number, patch: Partial<DropshipTier>) =>
    setS({ ...s, dropship_tiers: s.dropship_tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)) });

  return (
    <div className={box}>
      <h2 className="mb-1 text-lg font-bold">Levels, prize and invites</h2>
      <p className="mb-3 text-sm text-muted">
        Based on delivered sales in the last 30 days. Empty commission means the normal commission.
      </p>
      <label className="mb-3 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={s.dropship_tiers_enabled}
          onChange={(e) => setS({ ...s, dropship_tiers_enabled: e.target.checked })}
        />
        Levels are on
      </label>
      <div className="space-y-2">
        {s.dropship_tiers.map((t, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <input className={input} value={t.name} onChange={(e) => setTier(i, { name: e.target.value })} placeholder="Name" />
            <input
              className={`${input} w-36`}
              type="number"
              value={t.min_sales}
              onChange={(e) => setTier(i, { min_sales: Number(e.target.value) || 0 })}
              placeholder="From sales (Rs)"
            />
            <input
              className={`${input} w-32`}
              type="number"
              step="0.5"
              value={t.commission_rate ?? ""}
              onChange={(e) => setTier(i, { commission_rate: e.target.value === "" ? null : Number(e.target.value) })}
              placeholder="Commission %"
            />
            <label className="flex items-center gap-1 text-sm">
              <input type="checkbox" checked={t.free_delivery} onChange={(e) => setTier(i, { free_delivery: e.target.checked })} />
              Free delivery
            </label>
            <button
              className="text-sm text-danger"
              onClick={() => setS({ ...s, dropship_tiers: s.dropship_tiers.filter((_, j) => j !== i) })}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <button
        className="mt-2 text-sm text-primary"
        onClick={() =>
          setS({ ...s, dropship_tiers: [...s.dropship_tiers, { name: "", min_sales: 0, commission_rate: null, free_delivery: false }] })
        }
      >
        + Add level
      </button>
      <h3 className="mt-4 mb-1 font-semibold">Weekly prize</h3>
      <input
        className={`${input} w-full`}
        value={s.dropship_weekly_prize ?? ""}
        onChange={(e) => setS({ ...s, dropship_weekly_prize: e.target.value || null })}
        placeholder="e.g. Top seller gets Rs 2,000 bonus"
      />
      <h3 className="mt-4 mb-1 font-semibold">Invite and earn</h3>
      <p className="mb-2 text-sm text-muted">
        A dropshipper who brings a new one gets this bonus for each delivered (not returned) order of the new one, for the first days after joining.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.dropship_referral_on} onChange={(e) => setS({ ...s, dropship_referral_on: e.target.checked })} />
          On
        </label>
        <label className="flex items-center gap-2 text-sm">
          Bonus per order (Rs)
          <input className={`${input} w-24`} type="number" value={s.dropship_referral_bonus} onChange={(e) => setS({ ...s, dropship_referral_bonus: Number(e.target.value) || 0 })} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          For days
          <input className={`${input} w-20`} type="number" value={s.dropship_referral_days} onChange={(e) => setS({ ...s, dropship_referral_days: Math.max(1, Number(e.target.value) || 30) })} />
        </label>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button className={btn} disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "Saving…" : "Save"}
        </button>
        {save.isSuccess && <span className="text-sm text-success">Saved</span>}
        {save.error && <span className="text-sm text-danger">{(save.error as Error).message}</span>}
      </div>
    </div>
  );
}

function LeaderboardBox() {
  const [week, setWeek] = useState(0);
  const q = useQuery({ queryKey: ["ds-leaderboard", week], queryFn: () => dropshipLeaderboard(supabase, week) });
  return (
    <div className={box}>
      <div className="mb-3 flex items-center gap-2">
        <h2 className="mr-auto text-lg font-bold">Top sellers</h2>
        {[0, 1].map((w) => (
          <button
            key={w}
            className={`rounded-full px-3 py-1 text-sm ${week === w ? "bg-primary text-white" : "border border-border"}`}
            onClick={() => setWeek(w)}
          >
            {w === 0 ? "This week" : "Last week"}
          </button>
        ))}
      </div>
      {q.isLoading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : !q.data?.length ? (
        <p className="text-sm text-muted">No approved orders yet.</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {q.data.map((r) => (
              <tr key={r.rank} className="border-t border-border">
                <td className="py-2 font-bold">#{r.rank}</td>
                <td>{r.name}</td>
                <td>{r.order_count} orders</td>
                <td className="text-right font-semibold">Rs {Math.round(r.sales).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function CollectionProducts({ id }: { id: string }) {
  const qc = useQueryClient();
  const items = useQuery({ queryKey: ["ds-col-items", id], queryFn: () => adminListCollectionProducts(supabase, id) });
  const [term, setTerm] = useState("");
  const found = useQuery({
    queryKey: ["ds-col-search", term],
    enabled: term.trim().length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id, name")
        .ilike("name", `%${term.trim()}%`)
        .eq("status", "published")
        .limit(10);
      if (error) throw error;
      return data ?? [];
    },
  });
  const set = useMutation({
    mutationFn: (v: { pid: string; on: boolean }) => adminSetCollectionProduct(supabase, id, v.pid, v.on),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ds-col-items", id] }),
  });
  const inIt = new Set((items.data ?? []).map((x) => x.product_id));
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-background p-3">
      <input className={`${input} w-full`} value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search a product to add" />
      {(found.data ?? []).map((p) => (
        <div key={p.id} className="flex items-center justify-between text-sm">
          <span>{p.name}</span>
          <button className="text-primary disabled:opacity-40" disabled={inIt.has(p.id)} onClick={() => set.mutate({ pid: p.id, on: true })}>
            {inIt.has(p.id) ? "Added" : "Add"}
          </button>
        </div>
      ))}
      <p className="pt-2 text-xs font-semibold text-muted">In this collection ({items.data?.length ?? 0})</p>
      {(items.data ?? []).map((p) => (
        <div key={p.product_id} className="flex items-center justify-between text-sm">
          <span>{p.name}</span>
          <button className="text-danger" onClick={() => set.mutate({ pid: p.product_id, on: false })}>
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}

function CollectionsBox() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ds-collections"], queryFn: () => listDropshipCollections(supabase) });
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["ds-collections"] });
  const add = useMutation({
    mutationFn: () => adminSaveDropshipCollection(supabase, { name: name.trim(), emoji: emoji.trim() || null, sort_order: q.data?.length ?? 0 }),
    onSuccess: () => {
      setName("");
      setEmoji("");
      refresh();
    },
  });
  return (
    <div className={box}>
      <h2 className="mb-1 text-lg font-bold">Collections</h2>
      <p className="mb-3 text-sm text-muted">Season lists dropshippers see on top of their products (e.g. Winter, Eid, Back to school).</p>
      <div className="mb-3 flex gap-2">
        <input className={`${input} w-16`} value={emoji} onChange={(e) => setEmoji(e.target.value)} placeholder="❄️" />
        <input className={`${input} flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Collection name" />
        <button className={btn} disabled={!name.trim() || add.isPending} onClick={() => add.mutate()}>
          Add
        </button>
      </div>
      <div className="space-y-2">
        {(q.data ?? []).map((c) => (
          <div key={c.id} className="rounded-lg border border-border p-3">
            <div className="flex items-center gap-3">
              <span className="mr-auto font-semibold">
                {c.emoji} {c.name}
              </span>
              <label className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  checked={c.active}
                  onChange={(e) => adminSaveDropshipCollection(supabase, { ...c, active: e.target.checked }).then(refresh)}
                />
                Shown
              </label>
              <button className="text-sm text-primary" onClick={() => setOpen(open === c.id ? null : c.id)}>
                {open === c.id ? "Close" : "Products"}
              </button>
              <button
                className="text-sm text-danger"
                onClick={() => {
                  if (confirm(`Delete "${c.name}"?`)) adminDeleteDropshipCollection(supabase, c.id).then(refresh);
                }}
              >
                Delete
              </button>
            </div>
            {open === c.id && <CollectionProducts id={c.id} />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DropshipGrowthPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Dropship growth</h1>
      <DropshipDeliveryRates />
      <LevelsBox />
      <LeaderboardBox />
      <CollectionsBox />
    </div>
  );
}
