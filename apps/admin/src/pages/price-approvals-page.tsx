import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listPriceChanges, reviewPriceChanges, type PriceChangeRow } from "@kmo/shared/api";
import { PillTabs } from "@kmo/shared/ui";
import { supabase } from "../lib/supabase";

type Status = "pending" | "approved" | "rejected";
const TABS: { value: Status; label: string }[] = [
  { value: "pending", label: "Waiting" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

const money = (n: number) => `Rs. ${Number(n).toLocaleString("en-PK")}`;

/** Admin: prices sent from the Price updates screen. Approving applies them to the store. */
export function PriceApprovalsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>("pending");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<string | null>(null);

  const { data: rows, isLoading } = useQuery({
    queryKey: ["price-changes", status],
    queryFn: () => listPriceChanges(supabase, status),
  });

  // newest request per product wins; older pending ones for the same product are shown greyed
  const latestByProduct = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows ?? []) if (!m.has(r.product_id)) m.set(r.product_id, r.id);
    return m;
  }, [rows]);

  const review = useMutation({
    mutationFn: ({ ids, approve }: { ids: string[]; approve: boolean }) => reviewPriceChanges(supabase, ids, approve),
    onSuccess: (n, { approve }) => {
      setResult(approve ? `${n} price${n === 1 ? "" : "s"} updated on the store.` : `${n} rejected.`);
      setSelected(new Set());
      void queryClient.invalidateQueries({ queryKey: ["price-changes"] });
    },
  });

  const pending = status === "pending";
  // approve only the newest request per product, so an old price can't overwrite a newer one
  const approvable = (rows ?? []).filter((r) => latestByProduct.get(r.product_id) === r.id).map((r) => r.id);
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        Prices sent from <b>Price updates</b> (by you or staff). Approving changes the price on the store straight away.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PillTabs
          value={status}
          onChange={(v) => {
            setStatus(v);
            setSelected(new Set());
            setResult(null);
          }}
          options={TABS}
        />
        {pending && (rows?.length ?? 0) > 0 ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={review.isPending || selected.size === 0}
              onClick={() => review.mutate({ ids: [...selected], approve: false })}
              className="rounded-lg border border-border bg-white px-3.5 py-2 text-[12.5px] font-bold text-danger disabled:opacity-50"
            >
              Reject selected ({selected.size})
            </button>
            <button
              type="button"
              disabled={review.isPending || selected.size === 0}
              onClick={() => review.mutate({ ids: [...selected].filter((id) => approvable.includes(id)), approve: true })}
              className="rounded-lg border border-border bg-white px-3.5 py-2 text-[12.5px] font-bold text-primary disabled:opacity-50"
            >
              Approve selected ({selected.size})
            </button>
            <button
              type="button"
              disabled={review.isPending || approvable.length === 0}
              onClick={() => review.mutate({ ids: approvable, approve: true })}
              className="rounded-lg bg-accent px-3.5 py-2 text-[12.5px] font-bold text-white disabled:opacity-50"
            >
              {review.isPending ? "Saving…" : `Approve all (${approvable.length})`}
            </button>
          </div>
        ) : null}
      </div>
      {result ? <p className="text-[13px] font-semibold text-success">{result}</p> : null}
      {review.isError ? <p className="text-[13px] text-danger">{(review.error as Error).message}</p> : null}

      {isLoading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : (rows?.length ?? 0) === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">
          {pending ? "No prices waiting for approval." : `No ${status} prices yet.`}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead className="bg-surface-alt text-left font-mono text-[10px] uppercase tracking-[0.1em] text-muted-table">
              <tr>
                {pending ? <th className="w-10 px-4 py-3" /> : null}
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Old</th>
                <th className="px-4 py-3">New</th>
                <th className="px-4 py-3">Change</th>
                <th className="px-4 py-3">Sent by</th>
              </tr>
            </thead>
            <tbody>
              {rows!.map((r) => (
                <Row
                  key={r.id}
                  r={r}
                  pending={pending}
                  superseded={pending && latestByProduct.get(r.product_id) !== r.id}
                  checked={selected.has(r.id)}
                  onToggle={() => toggle(r.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Row({
  r,
  pending,
  superseded,
  checked,
  onToggle,
}: {
  r: PriceChangeRow;
  pending: boolean;
  superseded: boolean;
  checked: boolean;
  onToggle: () => void;
}) {
  const pct = Math.round(((r.new_price - r.old_price) / r.old_price) * 100);
  const movedSince = pending && r.products && Number(r.products.price) !== Number(r.old_price);
  return (
    <tr className={`border-t border-[#F5F0EE] align-top ${superseded ? "opacity-50" : ""}`}>
      {pending ? (
        <td className="px-4 py-3">
          <input type="checkbox" checked={checked} onChange={onToggle} aria-label="Select" />
        </td>
      ) : null}
      <td className="px-4 py-3">
        <p className="font-semibold text-ink-dark">{r.products?.name ?? "Deleted product"}</p>
        <p className="text-[11.5px] text-muted">
          {[r.products?.vendors?.store_name, r.products?.sku].filter(Boolean).join(" · ")}
        </p>
        {r.note ? <p className="text-[11.5px] text-muted">Note: {r.note}</p> : null}
        {superseded ? <p className="text-[11.5px] font-semibold text-muted">A newer price was sent for this product.</p> : null}
        {movedSince ? (
          <p className="text-[11.5px] font-semibold text-danger">Price changed since this was sent (now {money(r.products!.price)}).</p>
        ) : null}
      </td>
      <td className="px-4 py-3 text-muted">
        {money(r.old_price)}
        {r.old_compare_at_price ? <span className="block text-[11.5px] line-through">{money(r.old_compare_at_price)}</span> : null}
      </td>
      <td className="px-4 py-3 font-bold text-ink-dark">
        {money(r.new_price)}
        {r.new_compare_at_price && r.new_compare_at_price > r.new_price ? (
          <span className="block text-[11.5px] font-normal text-muted line-through">{money(r.new_compare_at_price)}</span>
        ) : null}
      </td>
      <td className={`px-4 py-3 font-bold ${pct > 0 ? "text-danger" : pct < 0 ? "text-success" : "text-muted"}`}>
        {pct > 0 ? "▲ +" : pct < 0 ? "▼ " : ""}
        {pct}%{Math.abs(pct) >= 30 ? <span className="block text-[11px] font-semibold">Big change, check</span> : null}
      </td>
      <td className="px-4 py-3 text-muted">
        {r.profiles?.full_name ?? "—"}
        <span className="block text-[11.5px]">
          {new Date(r.noted_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
        </span>
      </td>
    </tr>
  );
}
