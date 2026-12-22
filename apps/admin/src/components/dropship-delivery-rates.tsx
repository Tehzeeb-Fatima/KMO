import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminDeleteDropshipDeliveryRate,
  adminSaveDropshipDeliveryRate,
  describeDeliveryRate,
  listDropshipDeliveryRates,
  type DropshipDeliveryRate,
} from "@kmo/shared/api";
import { supabase } from "../lib/supabase";

const input = "w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[13px] outline-none focus:border-primary";
type Draft = { id?: string; city: string; base_kg: string; fee: string; per_kg: string };
const toDraft = (r?: DropshipDeliveryRate): Draft =>
  r
    ? { id: r.id, city: r.city, base_kg: String(r.base_kg), fee: String(r.fee), per_kg: String(r.per_kg) }
    : { city: "", base_kg: "1", fee: "", per_kg: "0" };

function RateRow({ draft, onDone }: { draft: Draft; onDone?: () => void }) {
  const qc = useQueryClient();
  const [d, setD] = useState(draft);
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => {
      const fee = Number(d.fee);
      const base = Number(d.base_kg);
      const per = Number(d.per_kg || 0);
      if (!d.city.trim()) throw new Error("Write a city (or Other).");
      if (!(fee >= 0) || d.fee === "" || !(base >= 0) || !(per >= 0)) throw new Error("Fill the numbers (0 or more).");
      return adminSaveDropshipDeliveryRate(supabase, { id: d.id, city: d.city, base_kg: base, fee, per_kg: per });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["dropship-delivery-rates"] });
      if (!d.id) setD(toDraft());
      onDone?.();
    },
  });
  const del = useMutation({
    mutationFn: () => adminDeleteDropshipDeliveryRate(supabase, d.id!),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["dropship-delivery-rates"] }),
  });

  return (
    <div className="flex flex-col gap-1 border-t border-[#F5F0EE] pt-2 first:border-t-0 first:pt-0">
      <div className="grid grid-cols-[1.3fr_0.8fr_0.9fr_0.9fr_auto] items-center gap-2">
        <input className={input} placeholder="City or Other" value={d.city} onChange={set("city")} />
        <input className={input} inputMode="decimal" placeholder="kg" value={d.base_kg} onChange={set("base_kg")} />
        <input className={input} inputMode="numeric" placeholder="Rs." value={d.fee} onChange={set("fee")} />
        <input className={input} inputMode="numeric" placeholder="Rs." value={d.per_kg} onChange={set("per_kg")} />
        <div className="flex gap-2">
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => save.mutate()}
            className="rounded-lg bg-primary px-3 py-1.5 text-[12.5px] font-bold text-white disabled:opacity-60"
          >
            {d.id ? "Save" : "Add"}
          </button>
          {d.id ? (
            <button
              type="button"
              disabled={del.isPending}
              onClick={() => confirm(`Remove the ${d.city} rate?`) && del.mutate()}
              className="rounded-lg border border-border px-3 py-1.5 text-[12.5px] font-semibold text-danger"
            >
              Remove
            </button>
          ) : null}
        </div>
      </div>
      {save.error ? <p className="text-xs font-semibold text-danger">{(save.error as Error).message}</p> : null}
      {del.error ? <p className="text-xs font-semibold text-danger">{(del.error as Error).message}</p> : null}
    </div>
  );
}

/** Admin: KMO's delivery charge to dropshippers by city and weight. */
export function DropshipDeliveryRates() {
  const rates = useQuery({ queryKey: ["dropship-delivery-rates"], queryFn: () => listDropshipDeliveryRates(supabase) });
  const list = rates.data ?? [];
  const hasOther = list.some((r) => r.city.trim().toLowerCase() === "other");

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
      <div>
        <h2 className="text-lg font-bold">Dropship delivery by city and weight</h2>
        <p className="text-[13px] text-muted">
          What KMO charges a dropshipper for delivery. The fee covers the parcel up to the kg you write; every started kg above
          that adds the "extra kg" amount. Write 0 extra for a fixed fee. Cities without their own row use <b>Other</b>. A
          dropshipper's own fee (on their row in Dropshippers) still wins. Dropshippers see these rates in their panel.
        </p>
      </div>
      {!hasOther && !rates.isLoading ? (
        <p className="rounded-lg bg-surface-alt px-3 py-2 text-[12.5px] text-muted">
          Add an <b>Other</b> row, or cities without a row use the flat "Delivery charge" in Settings.
        </p>
      ) : null}
      <div className="grid grid-cols-[1.3fr_0.8fr_0.9fr_0.9fr_auto] gap-2 text-[11.5px] font-semibold uppercase tracking-wide text-muted">
        <span>City</span>
        <span>Up to kg</span>
        <span>Fee (Rs.)</span>
        <span>Extra kg (Rs.)</span>
        <span className="w-[120px]" />
      </div>
      {rates.isLoading ? <p className="text-sm text-muted">Loading…</p> : null}
      {rates.isError ? <p className="text-sm text-danger">{(rates.error as Error).message}</p> : null}
      {list.map((r) => (
        <div key={r.id}>
          <RateRow draft={toDraft(r)} />
          <p className="text-[11.5px] text-muted">{describeDeliveryRate(r)}</p>
        </div>
      ))}
      <p className="pt-1 text-[12px] font-semibold text-ink-dark">Add a city</p>
      <RateRow draft={toDraft()} />
    </div>
  );
}
