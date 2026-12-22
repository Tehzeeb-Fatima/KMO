import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminApproveDropshipOrder,
  adminListDropshippers,
  adminMarkDropshipPaid,
  adminRejectDropshipOrder,
  listDropshipOrders,
  pushCourierBookings,
  type DropshipOrder,
  type DropshipOrderStatus,
} from "@kmo/shared/api";
import { supabase } from "../lib/supabase";

const STATUS: Record<DropshipOrderStatus, { label: string; color: string }> = {
  awaiting_payment: { label: "Awaiting payment", color: "var(--color-warning)" },
  pending: { label: "To approve", color: "var(--color-primary-light)" },
  approved: { label: "Approved", color: "var(--color-success)" },
  rejected: { label: "Rejected", color: "var(--color-danger)" },
  cancelled: { label: "Cancelled", color: "var(--color-muted)" },
};

const rs = (n: number) => `Rs. ${Number(n).toLocaleString()}`;

function whatsappLink(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `92${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}

/** Admin: dropship orders — confirm advance payments, approve (creates the
 *  vendor orders) or reject. */
export function DropshipOrdersPage() {
  const [tab, setTab] = useState<DropshipOrderStatus>("pending");
  const { data: orders, isLoading, error } = useQuery({
    queryKey: ["admin-dropship-orders"],
    queryFn: () => listDropshipOrders(supabase),
    refetchInterval: 2 * 60_000,
  });
  const { data: people } = useQuery({
    queryKey: ["admin-dropshippers"],
    queryFn: () => adminListDropshippers(supabase),
  });
  const byId = useMemo(() => new Map((people ?? []).map((p) => [p.id, p])), [people]);
  const count = (s: DropshipOrderStatus) => (orders ?? []).filter((o) => o.status === s).length;
  const rows = (orders ?? []).filter((o) => o.status === tab);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {(["pending", "awaiting_payment", "approved", "rejected", "cancelled"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setTab(s)}
            className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-bold ${tab === s ? "bg-primary text-white" : "border border-border bg-surface text-ink"}`}
          >
            {STATUS[s].label} ({count(s)})
          </button>
        ))}
      </div>
      {error ? (
        <p className="text-sm text-danger">{(error as Error).message}</p>
      ) : isLoading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-5 text-sm text-muted">Nothing here.</p>
      ) : (
        rows.map((o) => {
          const ds = byId.get(o.dropshipper_id);
          return <OrderRow key={o.id} order={o} dropshipper={ds ? { name: ds.full_name, phone: ds.phone } : null} />;
        })
      )}
    </div>
  );
}

function OrderRow({ order: o, dropshipper }: { order: DropshipOrder; dropshipper: { name: string; phone: string } | null }) {
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<string | null>(null);
  const done = () => queryClient.invalidateQueries({ queryKey: ["admin-dropship-orders"] });
  const paid = useMutation({ mutationFn: () => adminMarkDropshipPaid(supabase, o.id), onSuccess: done });
  const approve = useMutation({
    mutationFn: () => adminApproveDropshipOrder(supabase, o.id),
    onSuccess: (res) => {
      setCreated(res.map((r) => r.order_number).join(", "));
      void done();
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
  });
  const reject = useMutation({
    mutationFn: (note: string | null) => adminRejectDropshipOrder(supabase, o.id, note),
    onSuccess: done,
  });
  const err = (paid.error ?? approve.error ?? reject.error) as Error | null;
  const payToKmo = Number(o.cost_amount) + Number(o.delivery_fee) + Number(o.commission_amount);

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4 text-[13px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <span className="font-bold text-ink-dark">{o.order_number}</span>
        <span className="rounded-full px-2.5 py-0.5 text-[11.5px] font-bold text-white" style={{ background: STATUS[o.status].color }}>
          {STATUS[o.status].label}
        </span>
        <span className="font-semibold">{o.payment_method === "cod" ? `COD ${rs(o.cod_amount)}` : `Advance · dropshipper pays ${rs(payToKmo)}`}</span>
        <span className="text-muted">{new Date(o.created_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
        {o.source === "store" ? <span className="rounded-full bg-primary-tint px-2 py-0.5 text-[11.5px] font-bold text-primary">From their store page</span> : null}
      </div>
      <p>
        <span className="text-muted">Name on the parcel: </span>
        <b>{o.ship_as === "store" ? o.sender_name ?? "Their store" : "Karachi Mart Online"}</b>
        {o.ship_as === "store" ? <span className="text-muted"> (the phone on the parcel stays KMO's)</span> : null}
      </p>
      <p>
        <span className="text-muted">Dropshipper: </span>
        {dropshipper ? (
          <>
            {dropshipper.name} ·{" "}
            <a href={whatsappLink(dropshipper.phone)} target="_blank" rel="noreferrer" className="font-semibold text-success">
              {dropshipper.phone}
            </a>
          </>
        ) : (
          "—"
        )}
      </p>
      <p>
        <span className="text-muted">Deliver to: </span>
        {o.customer_name} · {o.customer_phone} · {o.address_line}
        {o.area ? `, ${o.area}` : ""}, {o.city}
      </p>
      {o.notes ? <p><span className="text-muted">Note: </span>{o.notes}</p> : null}
      <div className="flex flex-col gap-0.5">
        {o.dropship_order_items.map((i) => (
          <p key={i.id}>
            {i.quantity} × {i.product_name}
            {i.variant_label ? <span className="text-muted"> ({i.variant_label})</span> : null}
            <span className="text-muted"> — sells {rs(i.sell_price)}, cost {rs(i.dropship_price)}</span>
          </p>
        ))}
      </div>
      <p className="text-xs text-muted">
        Sale {rs(o.sale_amount)}
        {Number(o.customer_delivery) ? ` + customer delivery ${rs(o.customer_delivery)}` : ""} · vendor cost {rs(o.cost_amount)} · KMO delivery{" "}
        {rs(o.delivery_fee)} · KMO commission {rs(o.commission_amount)} ({Number(o.commission_rate)}%) · dropshipper profit{" "}
        <b>{rs(o.profit)}</b>
      </p>
      {o.admin_note ? <p className="text-xs text-danger">Reason: {o.admin_note}</p> : null}
      {created ? <p className="text-xs font-semibold text-success">Vendor order(s) created: {created}. Find them under Orders.</p> : null}
      {err ? <p className="text-xs text-danger">{err.message}</p> : null}
      {o.status === "approved" ? <Parcels dropshipOrderId={o.id} /> : null}

      <div className="flex flex-wrap gap-2">
        {o.status === "awaiting_payment" ? (
          <button
            type="button"
            disabled={paid.isPending}
            onClick={() => window.confirm(`Mark ${rs(payToKmo)} as received for ${o.order_number}?`) && paid.mutate()}
            className="rounded-lg bg-success px-3 py-1.5 text-[12.5px] font-bold text-white"
          >
            Payment received
          </button>
        ) : null}
        {o.status === "pending" ? (
          <button
            type="button"
            disabled={approve.isPending}
            onClick={() => window.confirm(`Approve ${o.order_number}? This sends it to the vendor(s) and takes the stock.`) && approve.mutate()}
            className="rounded-lg bg-success px-3 py-1.5 text-[12.5px] font-bold text-white"
          >
            {approve.isPending ? "Approving…" : "Approve & send to vendor"}
          </button>
        ) : null}
        {o.status === "pending" || o.status === "awaiting_payment" ? (
          <button
            type="button"
            disabled={reject.isPending}
            onClick={() => {
              const note = window.prompt("Reason (the dropshipper will see this). Leave empty for none.");
              if (note !== null) reject.mutate(note.trim() || null);
            }}
            className="rounded-lg border border-danger px-3 py-1.5 text-[12.5px] font-bold text-danger"
          >
            Reject
          </button>
        ) : null}
      </div>
    </div>
  );
}

interface Parcel {
  id: string;
  order_number: string;
  status: string;
  courier_booking_status: string;
  courier_tracking_id: string | null;
  vendors: { store_name: string } | null;
}

/** The vendor order(s) an approved dropship order became, each its own parcel,
 *  booked on KMO's courier account (KMO label, the dropshipper's COD). */
function Parcels({ dropshipOrderId }: { dropshipOrderId: string }) {
  const queryClient = useQueryClient();
  const key = ["dropship-parcels", dropshipOrderId];
  const { data: parcels } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("id, order_number, status, courier_booking_status, courier_tracking_id, vendors(store_name)")
        .eq("dropship_order_id" as never, dropshipOrderId as never)
        .order("id");
      if (error) throw error;
      return data as unknown as Parcel[];
    },
  });
  const book = useMutation({
    mutationFn: async (id: string) => {
      const r = (await pushCourierBookings(supabase, [id])).results[0];
      if (!r?.ok) throw new Error(r?.error ?? "Booking failed");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  if (!parcels?.length) return null;
  return (
    <div className="flex flex-col gap-1.5 rounded-lg bg-bg p-2.5">
      <p className="text-xs font-bold text-muted">Parcels (booked on KMO's courier account)</p>
      {parcels.map((p) => (
        <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
          <span className="font-semibold">#{p.order_number}</span>
          <span className="text-muted">{p.vendors?.store_name ?? "—"} · {p.status}</span>
          {p.courier_booking_status === "booked" ? (
            <span className="font-semibold text-success">Booked · Tracking {p.courier_tracking_id ?? "—"}</span>
          ) : (
            <button
              type="button"
              disabled={book.isPending}
              onClick={() => book.mutate(p.id)}
              className="rounded-lg bg-accent px-2.5 py-1 text-[12px] font-bold text-white disabled:opacity-60"
            >
              {book.isPending && book.variables === p.id ? "Booking…" : "Book courier (KMO)"}
            </button>
          )}
        </div>
      ))}
      {book.error ? <p className="text-xs text-danger">{(book.error as Error).message}</p> : null}
    </div>
  );
}
