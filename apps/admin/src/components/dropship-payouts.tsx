import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminAdjustDropshipWallet,
  adminListDropshipBalances,
  adminPayDropshipper,
  listDropshipLedger,
  type DropshipBalance,
} from "@kmo/shared/api";
import { supabase } from "../lib/supabase";

const rs = (n: number | string) => `Rs. ${Number(n).toLocaleString()}`;
const day = (d: string) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Weekly payouts: what KMO owes each dropshipper, and marking it paid. */
export function DropshipPayouts() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-dropship-balances"],
    queryFn: () => adminListDropshipBalances(supabase),
  });
  const due = (data ?? []).filter((d) => Number(d.balance) > 0);
  const total = due.reduce((s, d) => s + Number(d.balance), 0);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <p className="border-b border-border px-5 py-3 text-[13px] text-muted">
        {data?.length ? (
          <>
            To pay: <b className="text-ink-dark">{rs(total)}</b> to {due.length} dropshipper{due.length === 1 ? "" : "s"} · payout day{" "}
            <b className="text-ink-dark">
              {new Date(data[0]!.next_payout).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}
            </b>
          </>
        ) : (
          "Profit shows here after COD orders are delivered."
        )}
      </p>
      {error ? (
        <p className="p-5 text-sm text-danger">{(error as Error).message}</p>
      ) : isLoading ? (
        <p className="p-5 text-sm text-muted">Loading…</p>
      ) : !data?.length ? (
        <p className="p-5 text-sm text-muted">Nothing to pay yet.</p>
      ) : (
        data.map((d) => <Row key={d.dropshipper_id} d={d} />)
      )}
    </div>
  );
}

function Row({ d }: { d: DropshipBalance }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const balance = Number(d.balance);
  const { data: rows } = useQuery({
    queryKey: ["admin-dropship-ledger", d.dropshipper_id],
    queryFn: () => listDropshipLedger(supabase, d.dropshipper_id),
    enabled: open,
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-dropship-balances"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-dropship-ledger", d.dropshipper_id] });
  };
  const pay = useMutation({
    mutationFn: (reference: string | null) => adminPayDropshipper(supabase, d.dropshipper_id, balance, reference),
    onSettled: refresh,
  });
  const adjust = useMutation({
    mutationFn: ({ amount, note }: { amount: number; note: string }) => adminAdjustDropshipWallet(supabase, d.dropshipper_id, amount, note),
    onSettled: refresh,
  });
  const err = (pay.error ?? adjust.error) as Error | null;

  function askPay() {
    const ref = window.prompt(`Send ${rs(balance)} to ${d.full_name} first. Then enter the transaction ID (optional) and press OK to mark it paid.`, "");
    if (ref !== null) pay.mutate(ref.trim() || null);
  }
  function askAdjust() {
    const raw = window.prompt("Amount to add (use minus to take away), e.g. 500 or -500");
    if (raw === null) return;
    const amount = Number(raw);
    if (!raw.trim() || !Number.isFinite(amount) || amount === 0) return window.alert("Enter a number, e.g. 500 or -500.");
    const note = window.prompt("Reason (the dropshipper will see this)");
    if (note?.trim()) adjust.mutate({ amount, note: note.trim() });
  }

  return (
    <div className="border-t border-[#F5F0EE] px-5 py-4 text-[13px] first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="min-w-[220px] flex-1">
          <p className="font-bold text-ink-dark">
            {d.full_name}
            {d.business_name ? <span className="font-normal text-muted"> · {d.business_name}</span> : null}
          </p>
          <p className="text-muted">
            {d.payout_method && d.payout_account_number ? (
              <>
                {d.payout_method}
                {d.bank_name ? ` (${d.bank_name})` : ""} · {d.payout_account_title} · {d.payout_account_number}
              </>
            ) : (
              <span className="text-danger">No payout account added yet</span>
            )}
            {d.last_paid_at ? ` · last paid ${day(d.last_paid_at)}` : ""}
          </p>
        </div>
        <span className={`text-[15px] font-bold ${balance < 0 ? "text-danger" : "text-ink-dark"}`}>{rs(balance)}</span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={balance <= 0 || pay.isPending}
            onClick={askPay}
            className="rounded-lg bg-success px-3 py-1.5 text-[12.5px] font-bold text-white disabled:opacity-50"
          >
            {pay.isPending ? "Saving…" : "Mark paid"}
          </button>
          <button
            type="button"
            disabled={adjust.isPending}
            onClick={askAdjust}
            className="rounded-lg border border-border px-3 py-1.5 text-[12.5px] font-bold text-ink"
          >
            Adjust
          </button>
          <button type="button" onClick={() => setOpen(!open)} className="text-[12.5px] font-bold text-accent">
            {open ? "Hide" : "History"}
          </button>
        </div>
      </div>
      {err ? <p className="mt-2 text-xs text-danger">{err.message}</p> : null}
      {open ? (
        <div className="mt-3 flex flex-col gap-1 rounded-lg bg-surface-alt p-3 text-[12.5px]">
          {(rows ?? []).map((r) => (
            <p key={r.id} className="flex gap-3">
              <span className="w-[60px] shrink-0 text-muted">{day(r.created_at)}</span>
              <span className="flex-1">{r.note}</span>
              <span className={`font-bold ${Number(r.amount) > 0 ? "text-success" : "text-danger"}`}>{rs(r.amount)}</span>
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
