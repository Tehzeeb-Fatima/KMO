import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  adminDropshipperEmails,
  adminListDropshipBalances,
  listDropshipLedger,
  type DropshipOrder,
  type Dropshipper,
} from "@kmo/shared/api";
import { supabase } from "../lib/supabase";

/** Admin: everything about one dropshipper on one page. */

const CUSTOMER_URL = import.meta.env.VITE_CUSTOMER_URL ?? "https://karachimartonline.com";
const card = "flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5";
const rs = (n: number | null | undefined) => `Rs. ${Math.round(Number(n ?? 0)).toLocaleString()}`;
const day = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";

type Full = Dropshipper & { referral_code: string | null; referred_by: string | null; referred_at: string | null; member_since: string | null };

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-t border-[#F5F0EE] pt-2 text-[13px] first:border-t-0 first:pt-0">
      <span className="text-muted">{label}</span>
      <span className="break-all text-right font-semibold text-ink-dark">{value || "—"}</span>
    </div>
  );
}

export function DropshipperDetailPage() {
  const { id = "" } = useParams();

  const ds = useQuery({
    queryKey: ["admin-dropshipper", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("dropshippers" as never).select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as Full | null;
    },
  });
  const email = useQuery({
    queryKey: ["admin-dropshipper-email", id],
    queryFn: () => adminDropshipperEmails(supabase, [id]).then((m) => m[id] ?? null),
  });
  const balance = useQuery({
    queryKey: ["admin-dropship-balances"],
    queryFn: () => adminListDropshipBalances(supabase),
    select: (rows) => rows.find((r) => r.dropshipper_id === id) ?? null,
  });
  const orders = useQuery({
    queryKey: ["admin-dropshipper-orders", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("dropship_orders" as never)
        .select("id, order_number, customer_name, city, status, sale_amount, profit, source, created_at")
        .eq("dropshipper_id", id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as unknown as Pick<DropshipOrder, "id" | "order_number" | "customer_name" | "city" | "status" | "sale_amount" | "profit" | "source" | "created_at">[];
    },
  });
  const ledger = useQuery({ queryKey: ["admin-dropshipper-ledger", id], queryFn: () => listDropshipLedger(supabase, id) });
  const storeItems = useQuery({
    queryKey: ["admin-dropshipper-store-items", id],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("dropship_store_items" as never)
        .select("product_id", { count: "exact", head: true })
        .eq("dropshipper_id", id);
      if (error) throw error;
      return count ?? 0;
    },
  });
  const invites = useQuery({
    queryKey: ["admin-dropshipper-invites", id, ds.data?.referred_by],
    enabled: !!ds.data,
    queryFn: async () => {
      const [{ data: invited, error: e1 }, inviter] = await Promise.all([
        supabase.from("dropshippers" as never).select("id, full_name, status, referred_at").eq("referred_by", id).order("referred_at", { ascending: false }),
        ds.data!.referred_by
          ? supabase.from("dropshippers" as never).select("id, full_name").eq("id", ds.data!.referred_by).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (e1) throw e1;
      return {
        invited: (invited ?? []) as { id: string; full_name: string; status: string; referred_at: string | null }[],
        inviter: inviter.data as { id: string; full_name: string } | null,
      };
    },
  });

  if (ds.isLoading) return <p className="text-sm text-muted">Loading…</p>;
  if (ds.isError) return <p className="text-sm text-danger">{(ds.error as Error).message}</p>;
  const d = ds.data;
  if (!d) return <p className="text-sm text-muted">Dropshipper not found. <Link to="/dropshippers" className="font-semibold text-primary">Back</Link></p>;

  const orderList = orders.data ?? [];
  const delivered = orderList.filter((o) => o.status === "approved");
  const storeUrl = d.store_slug ? `${CUSTOMER_URL}/s/${d.store_slug}` : null;

  return (
    <div className="flex flex-col gap-4">
      <Link to="/dropshippers" className="w-fit text-[13px] font-semibold text-primary">← All dropshippers</Link>

      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[19px] font-extrabold text-ink-dark">{d.full_name}</p>
            <p className="text-[13px] text-muted">{d.business_name ?? "No business name"}</p>
          </div>
          <span className="rounded-full bg-surface-alt px-3 py-1 text-[12px] font-bold capitalize text-ink-dark">{d.status}</span>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={card}>
          <p className="font-bold text-ink-dark">Contact</p>
          <Row label="Email" value={email.data} />
          <Row label="Phone" value={d.phone} />
          <Row label="City" value={d.city} />
          <Row label="CNIC" value={d.cnic} />
          <Row label="Applied" value={day(d.created_at)} />
          <Row label="Approved" value={day(d.approved_at)} />
          {d.admin_note ? <Row label="Admin note" value={d.admin_note} /> : null}
        </div>

        <div className={card}>
          <p className="font-bold text-ink-dark">Payout account</p>
          {d.payout_method ? (
            <>
              <Row label="Method" value={<span className="capitalize">{d.payout_method}</span>} />
              {d.bank_name ? <Row label="Bank" value={d.bank_name} /> : null}
              <Row label="Account title" value={d.payout_account_title} />
              <Row label="Account number" value={d.payout_account_number} />
            </>
          ) : (
            <p className="text-[13px] text-muted">They haven't added a payout account yet.</p>
          )}
        </div>

        <div className={card}>
          <p className="font-bold text-ink-dark">Wallet</p>
          <Row label="Balance" value={balance.isLoading ? "…" : rs(balance.data?.balance)} />
          <Row label="Last paid" value={day(balance.data?.last_paid_at)} />
          <Row label="Next payout" value={day(balance.data?.next_payout)} />
          <Row label="KMO commission" value={d.commission_rate == null ? "default" : `${d.commission_rate}%`} />
          <Row label="Delivery fee" value={d.delivery_fee == null ? "default" : rs(d.delivery_fee)} />
        </div>

        <div className={card}>
          <p className="font-bold text-ink-dark">Store and invites</p>
          <Row label="Store" value={d.store_on ? "On" : "Off"} />
          <Row label="Store name" value={d.store_name} />
          <Row
            label="Store link"
            value={storeUrl ? <a href={storeUrl} target="_blank" rel="noreferrer" className="text-primary">{storeUrl}</a> : null}
          />
          <Row label="Products in store" value={storeItems.data ?? "…"} />
          <Row label="Parcel name" value={d.ship_as_default === "store" ? "Their store" : "KMO"} />
          <Row label="Invite code" value={d.referral_code} />
          <Row
            label="Invited by"
            value={invites.data?.inviter ? <Link to={`/dropshippers/${invites.data.inviter.id}`} className="text-primary">{invites.data.inviter.full_name}</Link> : null}
          />
          <Row label="People invited" value={invites.data?.invited.length ?? "…"} />
          {invites.data?.invited.map((p) => (
            <Link key={p.id} to={`/dropshippers/${p.id}`} className="text-[12.5px] text-primary">
              {p.full_name} · {p.status} · joined {day(p.referred_at)}
            </Link>
          ))}
        </div>
      </div>

      <div className={card}>
        <p className="font-bold text-ink-dark">
          Orders ({orderList.length}) · approved {delivered.length} · profit {rs(delivered.reduce((s, o) => s + Number(o.profit), 0))}
        </p>
        {orders.isLoading ? <p className="text-sm text-muted">Loading…</p> : null}
        {!orders.isLoading && orderList.length === 0 ? <p className="text-[13px] text-muted">No orders yet.</p> : null}
        {orderList.map((o) => (
          <div key={o.id} className="flex flex-wrap justify-between gap-2 border-t border-[#F5F0EE] pt-2 text-[13px]">
            <span>
              <b>{o.order_number}</b> · {o.customer_name} · {o.city}
              {o.source === "store" ? " · from store" : ""}
            </span>
            <span className="text-muted">
              {day(o.created_at)} · <span className="capitalize">{o.status.replace("_", " ")}</span> · sale {rs(o.sale_amount)} · profit {rs(o.profit)}
            </span>
          </div>
        ))}
      </div>

      <div className={card}>
        <p className="font-bold text-ink-dark">Wallet history</p>
        {ledger.isLoading ? <p className="text-sm text-muted">Loading…</p> : null}
        {!ledger.isLoading && (ledger.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nothing yet.</p> : null}
        {(ledger.data ?? []).map((l) => (
          <div key={l.id} className="flex justify-between gap-2 border-t border-[#F5F0EE] pt-2 text-[13px]">
            <span>
              {day(l.created_at)} · <span className="capitalize">{l.kind}</span> · {l.note}
            </span>
            <span className={Number(l.amount) < 0 ? "font-semibold text-danger" : "font-semibold text-success"}>{rs(l.amount)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
