import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { isSuperAdmin } from "../lib/bookkeeping";

type LogRow = { id: string; amount: number; products_changed: number; created_at: string };

/**
 * Super admin: add a fixed amount to the price of every product (1100 → 1200
 * with +100). The vendor keeps being paid the old price (saved as vendor
 * price); the extra is KMO's margin. A negative amount takes it back off.
 */
export function BulkPriceMarkup() {
  const qc = useQueryClient();
  const { data: superAdmin } = useQuery({ queryKey: ["is-super-admin"], queryFn: isSuperAdmin });
  const [amount, setAmount] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const log = useQuery({
    queryKey: ["price-markup-log"],
    enabled: superAdmin === true,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("price_markup_log")
        .select("id, amount, products_changed, created_at")
        .order("created_at", { ascending: false })
        .limit(5);
      if (error) throw error;
      return (data ?? []) as LogRow[];
    },
  });

  const apply = useMutation({
    mutationFn: async (n: number) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("admin_bulk_price_markup", { p_amount: n });
      if (error) throw error;
      return Number(data ?? 0);
    },
    onSuccess: (count, n) => {
      setAmount("");
      setMsg({ ok: true, text: `Done: ${count.toLocaleString()} products are now Rs.${Math.abs(n)} ${n > 0 ? "higher" : "lower"}.` });
      qc.invalidateQueries();
    },
    onError: async (e) => {
      const text = (e as Error).message;
      if (!/failed to fetch|networkerror|load failed/i.test(text)) {
        setMsg({ ok: false, text });
        return;
      }
      // No reply from the server: the change may or may not have gone through,
      // so check the log before anyone presses the button a second time.
      const before = log.data?.[0]?.id;
      const after = await log.refetch();
      if (after.isError) {
        setMsg({ ok: false, text: "No reply from the server. Check your internet, then refresh the page and look at Last changes before trying again." });
      } else if (after.data?.[0]?.id !== before) {
        setAmount("");
        setMsg({ ok: true, text: "The reply got lost, but the change was saved (see Last changes). Do not apply it again." });
        qc.invalidateQueries();
      } else {
        setMsg({ ok: false, text: "No reply from the server, and no change is saved yet. Wait a minute, refresh the page and check Last changes before trying again." });
      }
    },
  });

  if (superAdmin !== true) return null;

  const n = Number(amount);
  const valid = amount.trim() !== "" && Number.isFinite(n) && n !== 0;

  function submit() {
    if (!valid) return;
    const ex = 1100 + n;
    const ok = window.confirm(
      `${n > 0 ? "Add" : "Take off"} Rs.${Math.abs(n)} on ALL products?\n\nExample: Rs.1,100 → Rs.${ex.toLocaleString()}.\nSale (cut) prices and size prices change by the same amount.\nVendors keep being paid the old price; the difference is KMO's.`,
    );
    if (ok) {
      setMsg(null);
      apply.mutate(n);
    }
  }

  return (
    <div className="mb-4 flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] font-bold text-ink-dark">Change all prices</span>
        <span className="text-[12.5px] text-muted">Rs.</span>
        <input
          type="number"
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="e.g. 100"
          className="w-28 rounded-lg border border-border px-3 py-1.5 text-[14px]"
        />
        <button
          onClick={submit}
          disabled={!valid || apply.isPending}
          className="rounded-lg bg-primary px-4 py-1.5 text-[13px] font-bold text-white disabled:opacity-50"
        >
          {apply.isPending ? "Updating…" : "Apply to all products"}
        </button>
        {valid ? (
          <span className="text-[12.5px] text-muted">
            Rs.1,100 → Rs.{(1100 + n).toLocaleString()}
          </span>
        ) : null}
      </div>
      <p className="text-[12px] text-muted">
        Adds the amount to every product&rsquo;s price (use a minus amount, e.g. -100, to take it back). Vendors are still
        paid their old price; the extra is KMO&rsquo;s margin and shows in Bookkeeping.
      </p>
      {msg ? (
        <p className={`text-[13px] font-semibold ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>
      ) : null}
      {log.data?.length ? (
        <p className="text-[12px] text-muted">
          Last changes:{" "}
          {log.data
            .map(
              (r) =>
                `${Number(r.amount) > 0 ? "+" : ""}${Number(r.amount)} on ${r.products_changed} products (${new Date(r.created_at).toLocaleDateString()})`,
            )
            .join(" · ")}
        </p>
      ) : null}
    </div>
  );
}
