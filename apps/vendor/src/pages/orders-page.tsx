import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getMyVendor,
  getReturnPhotoUrls,
  RETURN_STATUS_LABEL,
  listVendorOrders,
  notifyAdmins,
  requestCourierBooking,
  courierStatusLabel,
  syncCourierStatuses,
  updateOrderStatus,
} from "@kmo/shared/api";
import type { OrderStatus } from "@kmo/shared/types";
import { ReturnDetails, StatusBadge } from "@kmo/shared/ui";
import { ORDER_STATUS_META, ORDER_STATUS_FLOW } from "@kmo/shared/lib";
import { supabase } from "../lib/supabase";

const COURIER_STATUS_META: Record<string, { label: string; variant: "success" | "warning" | "danger" | "info" }> = {
  not_requested: { label: "Not sent to courier", variant: "info" },
  pending_review: { label: "Awaiting admin review", variant: "warning" },
  rejected: { label: "Courier request rejected", variant: "danger" },
  booked: { label: "Booked with courier", variant: "success" },
};

const VENDOR_STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: "confirmed", label: "Confirm order" },
  { value: "processing", label: "Mark as processing" },
  { value: "ready_to_ship", label: "Mark as ready to ship" },
  { value: "shipped", label: "Mark as shipped" },
  { value: "out_for_delivery", label: "Mark as out for delivery" },
  { value: "delivered", label: "Mark as delivered" },
];

const FILTER_TABS: { label: string; value: OrderStatus | "all" }[] = [
  { label: "All", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Processing", value: "processing" },
  { label: "Shipped", value: "shipped" },
  { label: "Delivered", value: "delivered" },
  { label: "Cancelled", value: "cancelled" },
];

export function OrdersPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data: vendor } = useQuery({ queryKey: ["my-vendor"], queryFn: () => getMyVendor(supabase) });

  if (!vendor) return <p className="text-sm text-muted">Loading…</p>;

  if (selectedId) {
    return <OrderDetail vendorId={vendor.id} orderId={selectedId} onBack={() => setSelectedId(null)} />;
  }
  return <OrdersList vendorId={vendor.id} onOpen={setSelectedId} />;
}

function OrdersList({ vendorId, onOpen }: { vendorId: string; onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState<OrderStatus | "all">("all");
  const [search, setSearch] = useState("");
  const queryClient = useQueryClient();

  const { data: orders, isLoading } = useQuery({
    queryKey: ["vendor-orders", vendorId],
    queryFn: () => listVendorOrders(supabase, vendorId),
  });

  const filtered = useMemo(() => {
    if (!orders) return [];
    return orders.filter((o) => {
      if (filter !== "all" && o.status !== filter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!o.order_number.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [orders, filter, search]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selectableIds = useMemo(
    () => filtered.filter((o) => o.courier_booking_status === "not_requested" || o.courier_booking_status === "rejected").map((o) => o.id),
    [filtered],
  );
  const allSelectableSelected = selectableIds.length > 0 && selectableIds.every((id) => selected.has(id));

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllSelectable() {
    setSelected(allSelectableSelected ? new Set() : new Set(selectableIds));
  }

  const requestMutation = useMutation({
    mutationFn: (ids: string[]) => requestCourierBooking(supabase, ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vendor-orders", vendorId] });
      setSelected(new Set());
    },
  });

  return (
    <div>
      <div className="mb-3.5 flex flex-wrap gap-2">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setFilter(tab.value)}
            className="rounded-full px-[15px] py-2 text-[12.5px] font-bold"
            style={
              filter === tab.value
                ? { background: "var(--color-primary)", color: "#fff", border: "1px solid var(--color-primary)" }
                : { background: "#fff", color: "var(--color-primary)", border: "1px solid var(--color-border)" }
            }
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mb-[18px] flex items-center gap-3">
        <input
          placeholder="Search by order #…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-[300px] flex-1 rounded-lg border border-border px-[14px] py-[10px] text-[13px] outline-none focus:border-primary-light"
        />
      </div>

      {selected.size > 0 ? (
        <div className="mb-3 flex items-center gap-2.5 rounded-xl border border-border bg-primary-tint p-3">
          <span className="text-[13px] font-bold text-ink-dark">{selected.size} selected</span>
          <button
            type="button"
            disabled={requestMutation.isPending}
            onClick={() => requestMutation.mutate([...selected])}
            className="rounded-md bg-accent px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-60"
          >
            {requestMutation.isPending ? "Sending…" : "Book courier"}
          </button>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="ml-auto text-[12px] font-bold text-muted"
          >
            Clear
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <div className="min-w-[820px]">
          <div className="grid grid-cols-[28px_1fr_1.3fr_1fr_1fr_1fr_1.2fr] items-center bg-surface-alt px-5 py-3.5 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-table">
            <input
              type="checkbox"
              aria-label="Select all eligible orders"
              checked={allSelectableSelected}
              disabled={selectableIds.length === 0}
              onChange={toggleAllSelectable}
            />
            <span>Order</span>
            <span>Customer</span>
            <span>Date</span>
            <span className="text-right">Total</span>
            <span className="text-center">Status</span>
            <span className="text-center">Courier</span>
          </div>

          {isLoading ? (
            <p className="p-5 text-sm text-muted">Loading orders…</p>
          ) : filtered.length === 0 ? (
            <p className="p-5 text-sm text-muted">No orders yet.</p>
          ) : (
            filtered.map((o) => {
              const meta = ORDER_STATUS_META[o.status];
              const courierMeta = COURIER_STATUS_META[o.courier_booking_status];
              const selectable = o.courier_booking_status === "not_requested" || o.courier_booking_status === "rejected";
              return (
                <div
                  key={o.id}
                  className="grid min-w-[820px] grid-cols-[28px_1fr_1.3fr_1fr_1fr_1fr_1.2fr] items-center border-t border-[#F5F0EE] px-5 py-4 text-left"
                >
                  <input
                    type="checkbox"
                    aria-label={`Select order ${o.order_number}`}
                    checked={selected.has(o.id)}
                    disabled={!selectable}
                    onChange={() => toggleSelected(o.id)}
                    onClick={(e) => e.stopPropagation()}
                  />
                  <button type="button" onClick={() => onOpen(o.id)} className="truncate text-left">
                    <span className="text-[13px] font-bold text-primary">#{o.order_number}</span>
                  </button>
                  <button type="button" onClick={() => onOpen(o.id)} className="truncate text-left text-[12.5px] text-ink-dark">
                    {o.ship_name ?? o.profiles?.full_name ?? "Customer"}
                  </button>
                  <span className="flex flex-col text-[12.5px] text-muted">
                    <span>{new Date(o.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
                    <span className="text-[11px] text-muted-table">
                      {new Date(o.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                    </span>
                  </span>
                  <span className="text-right text-[13px] font-bold text-ink-dark">
                    Rs. {o.total.toLocaleString()}
                  </span>
                  <span className="flex justify-center">
                    <StatusBadge variant={o.returns?.[0] ? "warning" : meta.variant}>
                      {o.returns?.[0] ? RETURN_STATUS_LABEL[o.returns[0].status] : meta.label}
                    </StatusBadge>
                  </span>
                  <span className="flex justify-center">
                    <StatusBadge variant={courierMeta.variant}>
                      {(o.courier_booking_status === "booked" && courierStatusLabel(o.courier_live_status)) || courierMeta.label}
                    </StatusBadge>
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function OrderDetail({
  vendorId,
  orderId,
  onBack,
}: {
  vendorId: string;
  orderId: string;
  onBack: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: orders } = useQuery({
    queryKey: ["vendor-orders", vendorId],
    queryFn: () => listVendorOrders(supabase, vendorId),
  });
  const order = orders?.find((o) => o.id === orderId);

  const mutation = useMutation({
    mutationFn: async (status: OrderStatus) => {
      await updateOrderStatus(supabase, orderId, status);
      if (order) {
        await notifyAdmins(supabase, {
          type: "order_status",
          title: `Order #${order.order_number} → ${ORDER_STATUS_META[status].label}`,
          body: `${order.vendors?.store_name ?? "A vendor"} updated an order for ${order.profiles?.full_name ?? "a customer"}.`,
          link: "/orders",
        });
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["vendor-orders", vendorId] }),
  });

  const [statusChoice, setStatusChoice] = useState<OrderStatus | null>(null);

  if (!order) return <p className="text-sm text-muted">Loading order…</p>;

  const meta = ORDER_STATUS_META[order.status];
  const nextStatus = nextInFlow(order.status);
  const currentFlowIndex = ORDER_STATUS_FLOW.indexOf(order.status);
  const availableOptions = VENDOR_STATUS_OPTIONS.filter(
    (opt) => ORDER_STATUS_FLOW.indexOf(opt.value) >= currentFlowIndex,
  );
  const selectedStatus = statusChoice ?? nextStatus ?? availableOptions[0]?.value ?? null;

  return (
    <div>
      <button type="button" onClick={onBack} className="mb-4 text-[12.5px] font-bold text-accent">
        ← Back to orders
      </button>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-5">
          <div className="rounded-xl border border-border bg-surface p-6">
            <div className="flex items-center gap-3">
              <h1 className="text-lg font-bold text-ink">Order #{order.order_number}</h1>
              <StatusBadge variant={meta.variant}>{meta.label}</StatusBadge>
              {order.returns?.[0] ? (
                <StatusBadge variant="warning">{RETURN_STATUS_LABEL[order.returns[0].status]}</StatusBadge>
              ) : null}
            </div>
            <p className="mt-1 text-[12.5px] text-muted">
              Placed {new Date(order.created_at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}{" "}
              at {new Date(order.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-surface p-6">
            <p className="mb-3 text-[15px] font-bold text-ink">Items</p>
            <div className="flex flex-col gap-2">
              {order.order_items.map((item) => (
                <div key={item.id} className="flex justify-between text-[13px]">
                  <span className="text-ink-dark">
                    {item.product_name}
                    {item.variant_label ? ` (${item.variant_label})` : ""} × {item.quantity}
                  </span>
                  <span className="font-bold text-ink-dark">
                    {/* The vendor's own price (KMO's markup, if any, isn't theirs). */}
                    Rs. {((item.vendor_unit_price ?? item.unit_price) * item.quantity).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {order.returns?.map((r) => {
            const item = order.order_items.find((i) => i.id === r.order_item_id);
            return (
              <ReturnDetails
                key={r.id}
                request={r}
                statusLabel={RETURN_STATUS_LABEL[r.status]}
                itemName={item ? `${item.product_name}${item.variant_label ? ` (${item.variant_label})` : ""}` : undefined}
                loadPhotos={(paths) => getReturnPhotoUrls(supabase, paths)}
              >
                <p className="mt-3 text-[12.5px] text-muted">The KMO team will review this return and contact you.</p>
              </ReturnDetails>
            );
          })}
        </div>

        <div className="flex flex-col gap-4">
          <DeliverToCard order={order} />

          <CourierCard order={order} vendorId={vendorId} />

          <div className="rounded-xl border border-border bg-surface p-5">
            <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.06em] text-muted-table">
              Fulfilment
            </p>
            <div className="flex flex-col gap-1.5 text-[13px] text-ink-dark">
              <div className="flex justify-between gap-3">
                <span className="text-muted">Products</span>
                <span>Rs. {order.subtotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Delivery charge</span>
                <span>{order.delivery_fee > 0 ? `Rs. ${order.delivery_fee.toLocaleString()}` : "Free"}</span>
              </div>
              {order.subtotal + order.delivery_fee - order.total > 0 ? (
                <div className="flex justify-between gap-3">
                  <span className="text-muted">Discounts and wallet</span>
                  <span>− Rs. {(order.subtotal + order.delivery_fee - order.total).toLocaleString()}</span>
                </div>
              ) : null}
              <div className="flex justify-between gap-3 border-t border-border pt-1.5 font-bold">
                <span>{order.payment_method === "cod" ? "Collect from customer (COD)" : `Total (${order.payment_method})`}</span>
                <span>Rs. {order.total.toLocaleString()}</span>
              </div>
            </div>
          </div>

          {order.promotion_discount_amount > 0 ? (
            <div className="rounded-xl border border-border bg-surface p-5">
              <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.06em] text-muted-table">
                Promotion applied
              </p>
              <p className="text-[13px] text-ink-dark">
                Rs. {order.promotion_discount_amount.toLocaleString()} off this order
              </p>
              {order.promotion_vendor_funded_amount > 0 ? (
                <p className="mt-1 text-[12.5px] text-danger">
                  You cover Rs. {order.promotion_vendor_funded_amount.toLocaleString()} of it —
                  your payout for this order is reduced by that amount. Commission is still
                  calculated on the full price.
                </p>
              ) : (
                <p className="mt-1 text-[12.5px] text-success">
                  Fully covered by KMO — your payout for this order isn&rsquo;t affected.
                </p>
              )}
            </div>
          ) : null}

          {order.status !== "delivered" && order.status !== "cancelled" ? (
            <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-surface p-5">
              <p className="font-mono text-xs font-bold uppercase tracking-[0.06em] text-muted-table">
                Update status
              </p>
              {availableOptions.length > 0 ? (
                <>
                  <select
                    value={selectedStatus ?? ""}
                    onChange={(e) => setStatusChoice(e.target.value as OrderStatus)}
                    className="rounded-lg border border-border px-3 py-2.5 text-[13px] text-ink-dark outline-none focus:border-primary-light"
                  >
                    {availableOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => selectedStatus && mutation.mutate(selectedStatus)}
                    disabled={mutation.isPending || !selectedStatus}
                    className="rounded-[9px] bg-accent px-3 py-3 text-[13px] font-bold text-white disabled:opacity-60"
                  >
                    {mutation.isPending ? "Updating…" : "Update status"}
                  </button>
                </>
              ) : null}
              <button
                type="button"
                onClick={() => mutation.mutate("cancelled")}
                disabled={mutation.isPending}
                className="rounded-[9px] border border-border bg-white px-3 py-3 text-[13.5px] font-bold text-danger"
              >
                Cancel order
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function nextInFlow(status: OrderStatus): OrderStatus | null {
  const idx = ORDER_STATUS_FLOW.indexOf(status);
  if (idx === -1 || idx === ORDER_STATUS_FLOW.length - 1) return null;
  return ORDER_STATUS_FLOW[idx + 1];
}

function CourierCard({
  order,
  vendorId,
}: {
  order: { id: string; courier_booking_status: string; courier_tracking_id: string | null; courier_rejection_note: string | null; courier_live_status: string | null; dropship_order_id: string | null };
  vendorId: string;
}) {
  const queryClient = useQueryClient();
  const meta = COURIER_STATUS_META[order.courier_booking_status];
  // KMO orders (dropship) go out on KMO's own courier account.
  const isKmoOrder = !!order.dropship_order_id;
  const mutation = useMutation({
    mutationFn: () => requestCourierBooking(supabase, [order.id]),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["vendor-orders", vendorId] }),
  });
  const refresh = useMutation({
    mutationFn: async () => {
      const r = (await syncCourierStatuses(supabase, [order.id])).results[0];
      if (!r?.ok) throw new Error(r?.error ?? "Could not get the status");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["vendor-orders", vendorId] }),
  });
  const error = (mutation.error ?? refresh.error) as Error | null;

  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="flex items-center justify-between">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.06em] text-muted-table">Courier</p>
        <StatusBadge variant={meta.variant}>{meta.label}</StatusBadge>
      </div>
      {order.courier_booking_status === "booked" && order.courier_tracking_id ? (
        <div className="mt-2 text-[13px] text-ink-dark">
          <p>
            Tracking #: <span className="font-bold">{order.courier_tracking_id}</span>
          </p>
          <p className="mt-1">
            Status: <span className="font-bold">{courierStatusLabel(order.courier_live_status) ?? "Not updated yet"}</span>
            <button
              type="button"
              onClick={() => refresh.mutate()}
              disabled={refresh.isPending}
              className="ml-2 text-[12px] font-bold text-accent disabled:opacity-60"
            >
              {refresh.isPending ? "Checking…" : "Refresh"}
            </button>
          </p>
        </div>
      ) : null}
      {order.courier_booking_status === "rejected" && order.courier_rejection_note ? (
        <p className="mt-2 text-[12.5px] text-danger">Admin note: {order.courier_rejection_note}</p>
      ) : null}
      {isKmoOrder && order.courier_booking_status !== "booked" ? (
        <p className="mt-2 text-[12.5px] text-muted-table">
          KMO order: it is booked on KMO's courier account and the label shows KMO. Don't put your store name or bill in the parcel.
        </p>
      ) : null}
      {error ? <p className="mt-2 text-[12.5px] text-danger">{error.message}</p> : null}
      {order.courier_booking_status === "not_requested" || order.courier_booking_status === "rejected" ? (
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
          className="mt-3 w-full rounded-[9px] bg-accent px-3 py-2.5 text-[13px] font-bold text-white disabled:opacity-60"
        >
          {mutation.isPending ? "Sending…" : "Book courier"}
        </button>
      ) : null}
    </div>
  );
}

/** Where to send the parcel: copied onto the order at checkout. */
function DeliverToCard({
  order,
}: {
  order: {
    ship_name: string | null;
    ship_phone: string | null;
    ship_address_line: string | null;
    ship_area: string | null;
    ship_city: string | null;
  };
}) {
  const fromName = (order as { ship_from_name?: string | null }).ship_from_name;
  const [copied, setCopied] = useState(false);
  const addressText = [order.ship_address_line, order.ship_area, order.ship_city].filter(Boolean).join(", ");
  const fullText = [order.ship_name, order.ship_phone, addressText].filter(Boolean).join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked; the details are still on screen.
    }
  }

  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.06em] text-muted-table">Deliver to</p>
        {addressText ? (
          <button type="button" onClick={copy} className="text-[12px] font-bold text-accent">
            {copied ? "Copied ✓" : "Copy"}
          </button>
        ) : null}
      </div>
      {addressText ? (
        <div className="flex flex-col gap-1 text-[13px] text-ink-dark">
          {order.ship_name ? <p className="font-bold">{order.ship_name}</p> : null}
          {order.ship_phone ? (
            <a href={`tel:${order.ship_phone}`} className="w-fit font-semibold text-primary">
              {order.ship_phone}
            </a>
          ) : null}
          <p className="leading-[1.55]">{addressText}</p>
          {fromName ? (
            <p className="mt-1 rounded-lg bg-background px-2 py-1 text-[12px]">
              Write sender name on the parcel: <b>{fromName}</b>
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-[13px] text-muted">Address not available for this order. Please contact KMO.</p>
      )}
    </div>
  );
}
