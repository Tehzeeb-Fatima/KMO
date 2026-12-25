import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RETURN_STATUS_LABEL, getReturnPhotoUrls, updateReturnStatus,
  approveOrders,
  getOrdersNeedApproval,
  setOrdersNeedApproval,
  getProductsByIds,
  listAllOrders,
  listDeletedOrders,
  logAdminAction,
  notifyUser,
  restoreOrder,
  softDeleteOrder,
  updateOrderStatus,
  type AdminOrderRow,
} from "@kmo/shared/api";
import type { OrderStatus, ReturnStatus } from "@kmo/shared/types";
import { ConfirmDialog, ReturnDetails, StatusBadge } from "@kmo/shared/ui";
import { ORDER_STATUS_META, ORDER_STATUS_FLOW } from "@kmo/shared/lib";
import { useAuth } from "@kmo/shared/auth";
import { supabase } from "../lib/supabase";
import { isSuperAdmin } from "../lib/bookkeeping";

const CUSTOMER_URL = import.meta.env.VITE_CUSTOMER_URL ?? "https://karachimartonline.com";

export function OrdersPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data: orders, isLoading } = useQuery({
    queryKey: ["admin-orders"],
    queryFn: () => listAllOrders(supabase),
  });

  if (selectedId && orders) {
    const order = orders.find((o) => o.id === selectedId);
    if (order) return <OrderDetail order={order} onBack={() => setSelectedId(null)} />;
  }

  return (
    <div className="flex flex-col gap-5">
      <ApprovalBar orders={orders} />
      <OrdersList orders={orders} isLoading={isLoading} onOpen={setSelectedId} />
      <DeletedOrders />
    </div>
  );
}

const waiting = (o: AdminOrderRow) => !o.admin_approved_at && o.status !== "cancelled";

/** New orders wait here until KMO approves them; then the vendor sees them. */
function ApprovalBar({ orders }: { orders: AdminOrderRow[] | undefined }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const setting = useQuery({ queryKey: ["orders-need-approval"], queryFn: () => getOrdersNeedApproval(supabase) });
  const toggle = useMutation({
    mutationFn: (on: boolean) => setOrdersNeedApproval(supabase, on),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["orders-need-approval"] }),
  });
  const list = (orders ?? []).filter(waiting);
  const approveAll = useMutation({
    mutationFn: () => approveOrders(supabase, list.map((o) => o.id)),
    onSuccess: () => {
      if (user) for (const o of list) void logAdminAction(supabase, user.id, "order.approve", "order", o.id);
      void qc.invalidateQueries({ queryKey: ["admin-orders"] });
    },
  });
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface px-5 py-4 text-[13px]">
      <label className="flex items-center gap-2 font-semibold text-ink-dark">
        <input
          type="checkbox"
          checked={setting.data ?? true}
          disabled={setting.isLoading || toggle.isPending}
          onChange={(e) => toggle.mutate(e.target.checked)}
        />
        New orders need KMO approval before the vendor sees them
      </label>
      <span className="ml-auto font-semibold text-ink-dark">
        {list.length} waiting for approval
      </span>
      {list.length > 0 ? (
        <button
          type="button"
          disabled={approveAll.isPending}
          onClick={() => confirm(`Approve all ${list.length} waiting orders? Their vendors will see them.`) && approveAll.mutate()}
          className="rounded-lg bg-primary px-3.5 py-2 text-[12.5px] font-bold text-white disabled:opacity-60"
        >
          {approveAll.isPending ? "Approving…" : "Approve all"}
        </button>
      ) : null}
      {toggle.error || approveAll.error ? (
        <p className="w-full text-xs font-semibold text-danger">{((toggle.error ?? approveAll.error) as Error).message}</p>
      ) : null}
    </div>
  );
}

function DeletedOrders() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const { data: deleted } = useQuery({
    queryKey: ["admin-deleted-orders"],
    queryFn: () => listDeletedOrders(supabase),
    enabled: open,
  });
  const restore = useMutation({
    mutationFn: (id: string) => restoreOrder(supabase, id),
    onSuccess: (_v, id) => {
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      queryClient.invalidateQueries({ queryKey: ["admin-deleted-orders"] });
      if (user) void logAdminAction(supabase, user.id, "order.restore", "order", id);
    },
  });

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-fit text-[13px] font-bold text-primary"
      >
        {open ? "Hide deleted orders" : "Show deleted orders"}
      </button>
      {open && deleted?.length === 0 ? <p className="text-sm text-muted">No deleted orders.</p> : null}
      {open
        ? deleted?.map((o) => (
            <div
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4"
            >
              <span className="text-[13.5px] text-ink-dark">
                <b>#{o.order_number}</b> · {o.ship_name ?? "Customer"} · {o.store_name ?? "Vendor"} · Rs.{" "}
                {Number(o.total).toLocaleString()}
              </span>
              <button
                type="button"
                onClick={() => restore.mutate(o.id)}
                disabled={restore.isPending}
                className="rounded-md border border-border bg-white px-2.5 py-1.5 text-[11px] font-bold text-primary disabled:opacity-60"
              >
                Restore as cancelled
              </button>
            </div>
          ))
        : null}
    </div>
  );
}

function OrdersList({
  orders,
  isLoading,
  onOpen,
}: {
  orders: AdminOrderRow[] | undefined;
  isLoading: boolean;
  onOpen: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "all" | "waiting">("all");

  const filtered = useMemo(() => {
    if (!orders) return [];
    return orders.filter((o) => {
      if (statusFilter === "waiting") {
        if (!waiting(o)) return false;
      } else if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        o.order_number.toLowerCase().includes(q) ||
        (o.profiles?.full_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  return (
    <div>
      <div className="mb-[18px] flex items-center gap-3">
        <input
          placeholder="Search by order # or customer…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-[340px] flex-1 rounded-lg border border-border px-[14px] py-[10px] text-[13px] outline-none focus:border-primary-light"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as OrderStatus | "all" | "waiting")}
          className="rounded-lg border border-border px-[14px] py-[10px] text-[13px] text-ink-dark"
        >
          <option value="all">All statuses</option>
          <option value="waiting">Waiting for KMO approval</option>
          {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((s) => (
            <option key={s} value={s}>
              {ORDER_STATUS_META[s].label}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <div className="grid min-w-[640px] grid-cols-[1fr_1.5fr_1fr_1fr_1fr] bg-surface-alt px-5 py-3.5 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-table">
          <span>Order</span>
          <span>Customer / Vendor</span>
          <span>Date</span>
          <span>Total</span>
          <span>Status</span>
        </div>

        {isLoading ? (
          <p className="p-5 text-sm text-muted">Loading orders…</p>
        ) : filtered.length === 0 ? (
          <p className="p-5 text-sm text-muted">No orders yet.</p>
        ) : (
          filtered.map((o) => {
            const meta = ORDER_STATUS_META[o.status];
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => onOpen(o.id)}
                className="grid w-full min-w-[640px] grid-cols-[1fr_1.5fr_1fr_1fr_1fr] items-center border-t border-[#F5F0EE] px-5 py-4 text-left hover:bg-surface-alt"
              >
                <span className="text-[13px] font-bold text-primary">#{o.order_number}</span>
                <span className="flex flex-col text-[12.5px]">
                  <span className="text-ink-dark">{o.profiles?.full_name ?? "Customer"}</span>
                  <span className="text-muted-table">{o.vendors?.store_name}</span>
                </span>
                <span className="flex flex-col text-[12.5px] text-muted">
                  <span>{new Date(o.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
                  <span className="text-[11px] text-muted-table">
                    {new Date(o.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                  </span>
                </span>
                <span className="text-[13px] font-bold text-ink-dark">Rs. {o.total.toLocaleString()}</span>
                <span className="flex flex-col items-start gap-1">
                  <StatusBadge variant={meta.variant}>{meta.label}</StatusBadge>
                  {waiting(o) ? <StatusBadge variant="warning">Needs approval</StatusBadge> : null}
                  {o.returns?.[0] ? (
                    <StatusBadge variant="warning">{RETURN_STATUS_LABEL[o.returns[0].status]}</StatusBadge>
                  ) : null}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

function OrderDetail({
  order,
  onBack,
}: {
  order: AdminOrderRow;
  onBack: () => void;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const productIds = Array.from(
    new Set(order.order_items.map((i) => i.product_id).filter((id): id is string => !!id)),
  );
  const { data: products } = useQuery({
    queryKey: ["order-item-products", order.id],
    queryFn: () => getProductsByIds(supabase, productIds),
    enabled: productIds.length > 0,
  });
  const slugByProductId = new Map((products ?? []).map((p) => [p.id, p.slug]));

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteMutation = useMutation({
    mutationFn: () => softDeleteOrder(supabase, order.id),
    onSuccess: () => {
      if (user) void logAdminAction(supabase, user.id, "order.delete", "order", order.id);
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      queryClient.invalidateQueries({ queryKey: ["admin-deleted-orders"] });
      onBack();
    },
    onError: (err: Error) => {
      setDeleteError(err.message);
      setConfirmDelete(false);
    },
  });

  const { data: superAdmin } = useQuery({ queryKey: ["is-super-admin"], queryFn: isSuperAdmin });
  const [pickStatus, setPickStatus] = useState<OrderStatus | "">("");
  const [reason, setReason] = useState("");
  const needsReason = pickStatus === "cancelled" || pickStatus === "returned";

  const mutation = useMutation({
    mutationFn: async ({ status, note }: { status: OrderStatus; note?: string }) => {
      await updateOrderStatus(supabase, order.id, status);
      if (order.vendors?.owner_id) {
        await notifyUser(supabase, order.vendors.owner_id, {
          type: "order_status",
          title: `Order #${order.order_number} → ${ORDER_STATUS_META[status].label}`,
          body: note
            ? `The KMO team updated this order. Reason: ${note}`
            : "The KMO team updated the status of one of your orders.",
          link: "/orders",
        });
      }
      return { status, note };
    },
    onSuccess: ({ status, note }) => {
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      if (user)
        void logAdminAction(supabase, user.id, `order.status.${status}`, "order", order.id, note ? { reason: note } : undefined);
      setPickStatus("");
      setReason("");
    },
  });

  const meta = ORDER_STATUS_META[order.status];
  const nextStatus = nextInFlow(order.status);
  const approve = useMutation({
    mutationFn: () => approveOrders(supabase, [order.id]),
    onSuccess: () => {
      if (user) void logAdminAction(supabase, user.id, "order.approve", "order", order.id);
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
  });

  const returnMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ReturnStatus }) => updateReturnStatus(supabase, id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      queryClient.invalidateQueries({ queryKey: ["admin-returns"] });
    },
  });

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
            {waiting(order) ? (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-surface-alt px-4 py-3">
                <span className="text-[13px] font-semibold text-ink-dark">
                  Waiting for KMO approval. {order.vendors?.store_name ?? "The vendor"} can't see this order yet.
                </span>
                <button
                  type="button"
                  disabled={approve.isPending}
                  onClick={() => approve.mutate()}
                  className="rounded-lg bg-primary px-3.5 py-2 text-[12.5px] font-bold text-white disabled:opacity-60"
                >
                  {approve.isPending ? "Approving…" : "Approve and send to vendor"}
                </button>
                {approve.error ? <span className="text-xs font-semibold text-danger">{(approve.error as Error).message}</span> : null}
              </div>
            ) : null}
            <p className="mt-1 text-[12.5px] text-muted">
              Placed{" "}
              {new Date(order.created_at).toLocaleDateString(undefined, {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}{" "}
              at {new Date(order.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
              {" · "}
              {order.profiles?.full_name ?? "Customer"} · {order.vendors?.store_name}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-surface p-6">
            <p className="mb-3 text-[15px] font-bold text-ink">Items</p>
            <div className="flex flex-col gap-2">
              {order.order_items.map((item) => {
                const slug = item.product_id ? slugByProductId.get(item.product_id) : undefined;
                return (
                  <div key={item.id} className="flex justify-between text-[13px]">
                    <span className="text-ink-dark">
                      {slug ? (
                        <a
                          href={`${CUSTOMER_URL}/product/${slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-primary hover:underline"
                        >
                          {item.product_name}
                        </a>
                      ) : (
                        item.product_name
                      )}
                      {item.variant_label ? ` (${item.variant_label})` : ""} × {item.quantity}
                    </span>
                    <span className="flex flex-col items-end">
                      <span className="font-bold text-ink-dark">
                        Rs. {(item.unit_price * item.quantity).toLocaleString()}
                      </span>
                      {item.vendor_unit_price != null && Number(item.vendor_unit_price) !== Number(item.unit_price) ? (
                        <span className="text-[11.5px] text-muted">
                          Vendor price Rs. {Number(item.vendor_unit_price).toLocaleString()} each · KMO +Rs.{" "}
                          {((Number(item.unit_price) - Number(item.vendor_unit_price)) * item.quantity).toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-[11.5px] text-muted">Vendor price same</span>
                      )}
                    </span>
                  </div>
                );
              })}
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
                {r.status === "requested" ? (
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={returnMutation.isPending}
                      onClick={() => returnMutation.mutate({ id: r.id, status: "approved" })}
                      className="rounded-md bg-primary px-3 py-2 text-[12px] font-bold text-white disabled:opacity-60"
                    >
                      Approve return
                    </button>
                    <button
                      type="button"
                      disabled={returnMutation.isPending}
                      onClick={() => returnMutation.mutate({ id: r.id, status: "rejected" })}
                      className="rounded-md border border-border bg-white px-3 py-2 text-[12px] font-bold text-danger disabled:opacity-60"
                    >
                      Reject
                    </button>
                  </div>
                ) : r.status === "approved" || r.status === "processing" ? (
                  <button
                    type="button"
                    disabled={returnMutation.isPending}
                    onClick={() => returnMutation.mutate({ id: r.id, status: "resolved" })}
                    className="mt-3 rounded-md bg-primary px-3 py-2 text-[12px] font-bold text-white disabled:opacity-60"
                  >
                    Mark resolved
                  </button>
                ) : null}
              </ReturnDetails>
            );
          })}
        </div>

        <div className="flex flex-col gap-4">
          <div className="rounded-xl border border-border bg-surface p-5">
            <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.06em] text-muted-table">
              Customer
            </p>
            {order.ship_name || order.ship_phone || order.ship_address_line ? (
              <div className="flex flex-col gap-1 text-[13px] text-ink-dark">
                <p className="font-bold">{order.ship_name ?? order.profiles?.full_name ?? "Customer"}</p>
                {order.ship_phone ? (
                  <a href={`tel:${order.ship_phone}`} className="w-fit font-semibold text-primary">
                    {order.ship_phone}
                  </a>
                ) : null}
                <p className="leading-[1.55] text-muted">
                  {[order.ship_address_line, order.ship_area, order.ship_city].filter(Boolean).join(", ")}
                </p>
              </div>
            ) : (
              <p className="text-[13px] text-muted">{order.profiles?.full_name ?? "Customer"}</p>
            )}
          </div>

          {superAdmin ? (
            <div className="rounded-xl border border-border bg-surface p-5">
              <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.06em] text-muted-table">
                Vendor
              </p>
              <div className="flex flex-col gap-1 text-[13px] text-ink-dark">
                <p className="font-bold">{order.vendors?.store_name}</p>
                {order.vendors?.phone ? (
                  <a href={`tel:${order.vendors.phone}`} className="w-fit font-semibold text-primary">
                    {order.vendors.phone}
                  </a>
                ) : (
                  <p className="text-muted">No phone number saved</p>
                )}
              </div>
            </div>
          ) : null}

          <div className="rounded-xl border border-border bg-surface p-5">
            <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.06em] text-muted-table">
              Delivery
            </p>
            <p className="text-[13px] text-ink-dark">
              {order.payment_method === "cod" ? "Cash on delivery" : order.payment_method} · Rs.{" "}
              {order.total.toLocaleString()}
            </p>
          </div>

          {order.promotion_discount_amount > 0 ? (
            <div className="rounded-xl border border-border bg-surface p-5">
              <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.06em] text-muted-table">
                Promotion applied
              </p>
              <p className="text-[13px] text-ink-dark">
                Rs. {order.promotion_discount_amount.toLocaleString()} discount ·{" "}
                {order.commission_amount.toLocaleString()} commission unaffected
              </p>
              <div className="mt-1.5 flex justify-between text-[12px] text-muted">
                <span>KMO covers</span>
                <span className="font-semibold text-ink-dark">
                  Rs. {order.promotion_kmo_funded_amount.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between text-[12px] text-muted">
                <span>Vendor covers</span>
                <span className="font-semibold text-ink-dark">
                  Rs. {order.promotion_vendor_funded_amount.toLocaleString()}
                </span>
              </div>
            </div>
          ) : null}

          {/* super admin changes status with the list below; this only shows it */}
          {superAdmin ? (
            <div className="flex items-center justify-between gap-3 rounded-[9px] border border-border bg-surface px-4 py-3">
              <span className="text-[13px] text-muted">Current status</span>
              <StatusBadge variant={meta.variant}>{meta.label}</StatusBadge>
            </div>
          ) : null}
          {superAdmin === false && nextStatus && order.status !== "cancelled" ? (
            <button
              type="button"
              onClick={() => mutation.mutate({ status: nextStatus })}
              disabled={mutation.isPending}
              className="rounded-[9px] border border-border bg-white px-3 py-3 text-[13.5px] font-bold text-primary disabled:opacity-60"
            >
              Mark as {ORDER_STATUS_META[nextStatus].label.toLowerCase()}
            </button>
          ) : null}

          {superAdmin ? (
            <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
              <p className="font-mono text-xs font-bold uppercase tracking-[0.06em] text-muted-table">
                Set status (super admin)
              </p>
              <select
                value={pickStatus}
                onChange={(e) => setPickStatus(e.target.value as OrderStatus | "")}
                className="rounded-lg border border-border px-3 py-2.5 text-[13px] text-ink-dark"
              >
                <option value="">Select status…</option>
                {(Object.keys(ORDER_STATUS_META) as OrderStatus[])
                  .filter((s) => s !== order.status)
                  .map((s) => (
                    <option key={s} value={s}>
                      {s === "cancelled" ? "Reject / Cancel (with reason)" : ORDER_STATUS_META[s].label}
                    </option>
                  ))}
              </select>
              {needsReason ? (
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason (required)"
                  rows={3}
                  className="rounded-lg border border-border px-3 py-2 text-[13px] outline-none focus:border-primary-light"
                />
              ) : null}
              <button
                type="button"
                disabled={!pickStatus || (needsReason && !reason.trim()) || mutation.isPending}
                onClick={() =>
                  pickStatus && mutation.mutate({ status: pickStatus, note: needsReason ? reason.trim() : undefined })
                }
                className="rounded-[9px] bg-primary px-3 py-2.5 text-[13px] font-bold text-white disabled:opacity-50"
              >
                Update status
              </button>
              {mutation.isError ? (
                <p className="text-[12px] font-semibold text-danger">{(mutation.error as Error).message}</p>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="rounded-[9px] border border-border bg-white px-3 py-3 text-[13.5px] font-bold text-danger"
          >
            Delete order
          </button>
          {deleteError ? <p className="text-[12.5px] font-semibold text-danger">{deleteError}</p> : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete order #${order.order_number}?`}
        message="For test orders. It will be cancelled, any wallet or points refunded, stock returned, and it will disappear from customer, vendor and admin lists and reports. You can restore it from Show deleted orders, but it comes back as cancelled."
        confirmLabel="Delete"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}

function nextInFlow(status: OrderStatus): OrderStatus | null {
  const idx = ORDER_STATUS_FLOW.indexOf(status);
  if (idx === -1 || idx === ORDER_STATUS_FLOW.length - 1) return null;
  return ORDER_STATUS_FLOW[idx + 1];
}
