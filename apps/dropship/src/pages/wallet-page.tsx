import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@kmo/shared/auth";
import { getMyDropshipWallet, listDropshipLedger } from "@kmo/shared/api";
import { supabase } from "../lib/supabase";
import { rs } from "../lib/format";

const day = (d: string) => new Date(d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** The dropshipper's money: balance, next payout and every entry behind it. */
export function WalletPage() {
  const { user } = useAuth();
  const { data: w, error, isLoading } = useQuery({
    queryKey: ["my-dropship-wallet"],
    queryFn: () => getMyDropshipWallet(supabase),
  });
  const { data: rows, error: rowsError } = useQuery({
    queryKey: ["my-dropship-ledger", user?.id],
    queryFn: () => listDropshipLedger(supabase, user!.id),
    enabled: !!user,
  });

  if (error) return <p className="text-sm text-danger">{(error as Error).message}</p>;
  if (isLoading || !w) return <p className="text-sm text-muted">Loading…</p>;

  const balance = Number(w.balance);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card
          label="Balance"
          value={rs(balance)}
          hint={balance > 0 ? `Next payout day: ${day(w.next_payout)}` : balance < 0 ? "Made up from your next profits" : "Profit is added after delivery"}
          danger={balance < 0}
        />
        <Card label="On the way (COD)" value={rs(w.on_the_way)} hint="Added when these orders are delivered" />
        <Card label="Paid to you so far" value={rs(w.paid_out)} hint="To the account in My profile" />
      </div>

      <div className="rounded-xl border border-border bg-surface p-4 text-[12.5px] text-muted">
        <p>COD orders: your profit is added here after delivery.</p>
        <p>Advance orders: your customer already paid you, so nothing is added on delivery.</p>
        <p>
          Returned parcels: you pay the delivery charge
          {Number(w.return_fee) > 0 ? ` and a return charge of ${rs(w.return_fee)} per parcel` : ""}.
        </p>
        {Number(w.monthly_fee) > 0 && w.fee_starts ? (
          <p>
            Monthly fee: {rs(w.monthly_fee)}, taken from your balance from {day(w.fee_starts)}.
          </p>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <p className="border-b border-border px-5 py-3 text-[13px] font-bold text-ink-dark">History</p>
        {rowsError ? (
          <p className="p-5 text-sm text-danger">{(rowsError as Error).message}</p>
        ) : !rows ? (
          <p className="p-5 text-sm text-muted">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="p-5 text-sm text-muted">Nothing yet.</p>
        ) : (
          rows.map((r) => (
            <div key={r.id} className="flex items-center gap-3 border-t border-border px-5 py-3 text-[13px] first:border-t-0">
              <span className="w-[90px] shrink-0 text-muted">{day(r.created_at)}</span>
              <span className="flex-1 text-ink-dark">{r.note}</span>
              <span className={`font-bold ${Number(r.amount) > 0 ? "text-success" : "text-danger"}`}>
                {Number(r.amount) > 0 ? "+" : ""}
                {rs(r.amount)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function Card({ label, value, hint, danger }: { label: string; value: string; hint: string; danger?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-[12px] font-semibold text-muted">{label}</p>
      <p className={`mt-1 text-[22px] font-bold ${danger ? "text-danger" : "text-ink-dark"}`}>{value}</p>
      <p className="mt-1 text-[11.5px] text-muted">{hint}</p>
    </div>
  );
}
