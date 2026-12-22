import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  cancelDropshipOrder,
  courierStatusLabel,
  getDropshipOrderProgress,
  listDropshipOrders,
  setDropshipShipAs,
  TRACK_BASE_URL,
  type DropshipOrder,
  type DropshipOrderStatus,
} from "@kmo/shared/api";
import { supabase } from "../lib/supabase";
import { rs } from "../lib/format";

const STATUS: Record<DropshipOrderStatus, { label: string; color: string }> = {
  awaiting_payment: { label: "Waiting for your payment", color: "var(--color-warning)" },
  pending: { label: "Waiting for KMO approval", color: "var(--color-primary-light)" },
  approved: { label: "Approved", color: "var(--color-success)" },
  rejected: { label: "Rejected", color: "var(--color-danger)" },
  cancelled: { label: "Cancelled", color: "var(--color-muted)" },
};

const ORDER_STATUS_LABEL: Record<string, string> = {
  pending: "Being prepared",
  confirmed: "Confirmed",
  processing: "Being packed",
  ready_to_ship: "Ready to ship",
  shipped: "Shipped",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

export function OrdersPage() {
  const [params] = useSearchParams();
  const placed = params.get("placed");
  const { data, isLoading, error } = useQuery({
    queryKey: ["my-dropship-orders"],
    queryFn: () => listDropshipOrders(supabase),
  });

  return (
    <div className="flex flex-col gap-4">
      {placed ? (
        <p className="rounded-xl border border-success bg-surface p-4 text-sm text-ink-dark">
          Order <b>{placed}</b> placed. KMO will review it shortly.
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-danger">{(error as Error).message}</p>
      ) : isLoading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : !data || data.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-6 text-sm text-muted">No orders yet.</p>
      ) : (
        data.map((o) => <OrderCard key={o.id} order={o} />)
      )}
    </div>
  );
}

function OrderCard({ order: o }: { order: DropshipOrder }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const cancel = useMutation({
    mutationFn: () => cancelDropshipOrder(supabase, o.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["my-dropship-orders"] }),
  });
  const { data: progress } = useQuery({
    queryKey: ["my-dropship-progress", o.id],
    queryFn: () => getDropshipOrderProgress(supabase, o.id),
    enabled: o.status === "approved",
  });
  const s = STATUS[o.status];

  return (
    <div className="rounded-xl border border-border bg-surface p-4 text-[13px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <span className="font-bold text-ink-dark">{o.order_number}</span>
        <span className="rounded-full px-2.5 py-0.5 text-[11.5px] font-bold text-white" style={{ background: s.color }}>
          {s.label}
        </span>
        {progress?.length ? (
          <span className="text-[12px] font-semibold text-primary">
            {Array.from(new Set(progress.map((p) => ORDER_STATUS_LABEL[p.status] ?? p.status))).join(" / ")}
            {progress.find((p) => p.courier_live_status) ? ` · ${courierStatusLabel(progress.find((p) => p.courier_live_status)!.courier_live_status)}` : ""}
            {progress.find((p) => p.courier_tracking_id) ? ` · Tracking ${progress.find((p) => p.courier_tracking_id)!.courier_tracking_id}` : ""}
          </span>
        ) : null}
        <span className="text-muted">{o.customer_name} · {o.city}</span>
        <span className="text-muted">{new Date(o.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
        <span className="ml-auto font-bold text-success">Profit {rs(o.profit)}</span>
        <button type="button" onClick={() => setOpen(!open)} className="text-[12px] font-bold text-accent">
          {open ? "Hide" : "Details"}
        </button>
      </div>
      {o.status === "awaiting_payment" ? (
        <p className="mt-2 text-xs text-warning">
          Send KMO {rs(Number(o.cost_amount) + Number(o.delivery_fee) + Number(o.commission_amount))} and message KMO with order number {o.order_number}.
        </p>
      ) : null}
      {o.status === "rejected" && o.admin_note ? <p className="mt-2 text-xs text-danger">Reason: {o.admin_note}</p> : null}
      {open ? (
        <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
          {o.source === "store" ? <p className="font-semibold text-accent">This order came from your store page.</p> : null}
          <ParcelName order={o} />
          {o.track_code ? <TrackBox order={o} /> : null}
          {o.dropship_order_items.map((i) => (
            <p key={i.id}>
              {i.quantity} × {i.product_name}
              {i.variant_label ? <span className="text-muted"> ({i.variant_label})</span> : null} — {rs(i.sell_price)} each
              <span className="text-muted"> (cost {rs(i.dropship_price)})</span>
            </p>
          ))}
          <p className="text-muted">
            {o.customer_phone} · {o.address_line}
            {o.area ? `, ${o.area}` : ""}, {o.city}
          </p>
          <p className="text-muted">
            {o.payment_method === "cod" ? `COD ${rs(o.cod_amount)}` : "Advance"} · sale {rs(o.sale_amount)} · cost {rs(o.cost_amount)} · delivery{" "}
            {rs(o.delivery_fee)} · commission {rs(o.commission_amount)} ({Number(o.commission_rate)}%)
          </p>
          {o.status === "awaiting_payment" || o.status === "pending" ? (
            <button
              type="button"
              disabled={cancel.isPending}
              onClick={() => window.confirm("Cancel this order?") && cancel.mutate()}
              className="self-start rounded-lg border border-danger px-3 py-1.5 text-[12px] font-bold text-danger"
            >
              Cancel order
            </button>
          ) : null}
          {cancel.error ? <p className="text-xs text-danger">{(cancel.error as Error).message}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Tracking link the dropshipper can send to the customer. */
function TrackBox({ order: o }: { order: DropshipOrder }) {
  const [copied, setCopied] = useState(false);
  const link = `${TRACK_BASE_URL}${o.track_code}`;
  const msg = `Track your order ${o.order_number} here: ${link}`;
  const wa = o.customer_phone.replace(/\D/g, "").replace(/^0/, "92");
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-alt p-2.5">
      <span className="text-muted">Tracking for your customer:</span>
      <a href={link} target="_blank" rel="noreferrer" className="font-semibold text-primary">
        {link}
      </a>
      <button
        type="button"
        onClick={() => void navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}
        className="rounded-md border border-border px-2 py-1 text-[12px] font-semibold"
      >
        {copied ? "Copied ✓" : "Copy"}
      </button>
      <a href={`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="rounded-md bg-[#25D366] px-2 py-1 text-[12px] font-bold text-white">
        Send to customer
      </a>
    </div>
  );
}

/** The sender name on the parcel; changeable until KMO accepts the order. */
function ParcelName({ order: o }: { order: DropshipOrder }) {
  const qc = useQueryClient();
  const change = useMutation({
    mutationFn: (v: "kmo" | "store") => setDropshipShipAs(supabase, o.id, v),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-dropship-orders"] }),
  });
  const can = o.status === "pending" || o.status === "awaiting_payment";
  return (
    <p className="text-muted">
      Name on the parcel: <b className="text-ink">{o.sender_name || "Karachi Mart Online"}</b>
      {can ? (
        <button
          type="button"
          disabled={change.isPending}
          onClick={() => change.mutate(o.ship_as === "store" ? "kmo" : "store")}
          className="ml-2 text-[12px] font-semibold text-primary"
        >
          {o.ship_as === "store" ? "Send as KMO" : "Send with my store name"}
        </button>
      ) : null}
      {change.error ? <span className="ml-2 text-danger">{(change.error as Error).message}</span> : null}
    </p>
  );
}
