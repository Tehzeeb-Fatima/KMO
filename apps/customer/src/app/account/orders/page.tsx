"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createReturnRequest, listMyOrders, RETURN_STATUS_LABEL, type OrderWithItems } from "@kmo/shared/api";
import { StatusBadge } from "@kmo/shared/ui";
import { ORDER_STATUS_META, ORDER_STATUS_FLOW } from "@kmo/shared/lib";
import { useAuth } from "@kmo/shared/auth";
import { RequireAuth } from "@/components/require-auth";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n/language-context";
import { ListSkeleton } from "@/components/page-loader";
import { CameraCapture } from "@/components/camera-capture";

const MAX_RETURN_PHOTOS = 4;

export default function OrdersPage() {
  return (
    <RequireAuth allowedRoles={["customer"]}>
      <OrdersContent />
    </RequireAuth>
  );
}


function OrdersContent() {
  const { t } = useLanguage();
  const { data: orders, isLoading } = useQuery({
    queryKey: ["my-orders"],
    queryFn: () => listMyOrders(supabase),
  });

  return (
    <div className="mx-auto w-full max-w-[900px] px-4 py-8 sm:px-6">
      <h1 className="mb-5 text-xl font-extrabold tracking-[-0.03em] text-ink sm:text-2xl">
        {t.account.yourOrders}
      </h1>


      {isLoading ? (
        <ListSkeleton rows={3} rowClassName="h-28" />
      ) : !orders || orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-[15.5px] text-muted">
          {t.account.noOrdersPlaced}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {orders.map((order) => (
            <OrderCard key={order.id} order={order} />
          ))}
        </div>
      )}
    </div>
  );
}

const rs = (n: number) => `Rs. ${Number(n).toLocaleString()}`;

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className="font-semibold text-ink-dark">{value}</span>
    </div>
  );
}

function OrderCard({ order }: { order: OrderWithItems }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [returningItemId, setReturningItemId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  // free the preview links when the card goes away
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  function resetReturnForm() {
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]);
    setReason("");
    setReturningItemId(null);
  }

  const meta = ORDER_STATUS_META[order.status];
  const stepIndex = ORDER_STATUS_FLOW.indexOf(order.status);
  const isTerminal = order.status === "cancelled" || order.status === "returned";
  const canReturn = order.status === "delivered";

  const returnMutation = useMutation({
    mutationFn: (orderItemId: string) =>
      createReturnRequest(supabase, {
        orderId: order.id,
        orderItemId,
        customerId: user!.id,
        reason,
        photos: photos.map((p) => p.blob),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-orders"] });
      resetReturnForm();
    },
  });

  return (
    <div className="rounded-xl border border-border bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[15.5px] font-bold text-ink-dark">
            {t.account.orderNumber}{order.order_number} · {order.vendors?.store_name}
          </p>
          <p className="text-[13.5px] text-muted">
            {t.account.placed}{" "}
            {new Date(order.created_at).toLocaleDateString(undefined, {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}{" "}
            {new Date(order.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge variant={meta.variant}>{meta.label}</StatusBadge>
          {order.returns?.[0] ? (
            <StatusBadge variant="warning">{RETURN_STATUS_LABEL[order.returns[0].status]}</StatusBadge>
          ) : null}
        </div>
      </div>

      {!isTerminal ? (
        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto">
          {ORDER_STATUS_FLOW.map((s, i) => (
            <div key={s} className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  background: i <= stepIndex ? "var(--color-accent)" : "var(--color-border)",
                }}
              />
              {i < ORDER_STATUS_FLOW.length - 1 ? (
                <span
                  className="h-px w-6 shrink-0"
                  style={{ background: i < stepIndex ? "var(--color-accent)" : "var(--color-border)" }}
                />
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      <div className="mt-4 flex flex-col gap-2 border-t border-[#F1EAE6] pt-4">
        {order.order_items.map((item) => (
          <div key={item.id} className="flex items-center justify-between text-[15px]">
            <span className="text-ink-dark">
              {item.product_name}
              {item.variant_label ? ` (${item.variant_label})` : ""} × {item.quantity}
            </span>
            <div className="flex items-center gap-3">
              <span className="font-bold text-ink-dark">
                Rs. {(item.unit_price * item.quantity).toLocaleString()}
              </span>
              {order.returns?.some((r) => r.order_item_id === item.id) ? (
                <span className="text-[13.5px] font-bold text-muted">
                  {RETURN_STATUS_LABEL[order.returns.find((r) => r.order_item_id === item.id)!.status]}
                </span>
              ) : canReturn ? (
                <button
                  type="button"
                  onClick={() => {
                    resetReturnForm();
                    returnMutation.reset();
                    setReturningItemId(item.id);
                  }}
                  className="text-[13.5px] font-bold text-accent"
                >
                  {t.account.returnAction}
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {returningItemId ? (
        <div className="mt-4 flex flex-col gap-2 rounded-lg bg-surface-alt p-3.5">
          <textarea
            placeholder={t.account.returnReasonPlaceholder}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            className="rounded-lg border border-border px-3 py-2 text-[15px] outline-none focus:border-primary-light"
          />
          <p className="text-[13.5px] font-semibold text-ink-dark">
            {t.account.returnPhotos} <span className="text-danger">*</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {photos.map((photo, i) => (
              <div key={photo.url} className="relative">
                <img src={photo.url} alt="" className="h-20 w-20 rounded-lg border border-border object-cover" />
                <button
                  type="button"
                  aria-label={t.account.remove}
                  onClick={() => {
                    URL.revokeObjectURL(photo.url);
                    setPhotos((list) => list.filter((_, n) => n !== i));
                  }}
                  className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[14px] text-white"
                >
                  ×
                </button>
              </div>
            ))}
            {photos.length < MAX_RETURN_PHOTOS ? (
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-accent text-[12.5px] font-bold text-accent"
              >
                <span aria-hidden="true" className="text-[22px] leading-none">+</span>
                {t.account.takePhoto}
              </button>
            ) : null}
          </div>
          {cameraOpen ? (
            <CameraCapture
              onClose={() => setCameraOpen(false)}
              onCapture={(blob) => {
                setPhotos((list) => [...list, { blob, url: URL.createObjectURL(blob) }]);
                setCameraOpen(false);
              }}
            />
          ) : null}
          {returnMutation.isError ? (
            <p className="text-[13.5px] text-danger">{(returnMutation.error as Error).message}</p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!reason.trim() || !photos.length || returnMutation.isPending}
              onClick={() => returnMutation.mutate(returningItemId)}
              className="rounded-lg bg-accent px-4 py-2 text-[13.5px] font-bold text-white disabled:opacity-60"
            >
              {returnMutation.isPending ? t.account.submittingReturn : t.account.submitReturnRequest}
            </button>
            <button
              type="button"
              onClick={resetReturnForm}
              className="text-[13.5px] font-bold text-primary"
            >
              {t.account.cancel}
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-4 flex flex-col gap-1.5 border-t border-[#F1EAE6] pt-4 text-[15px]">
        <SummaryRow label="Subtotal" value={rs(order.subtotal)} />
        <SummaryRow
          label={order.delivery_method === "founder" ? "Delivery (Hand Deliver By the Founder)" : t.checkout.delivery}
          value={Number(order.delivery_fee) > 0 ? rs(order.delivery_fee) : t.checkout.free}
        />
        {Number(order.promotion_discount_amount) > 0 ? (
          <SummaryRow label={t.checkout.promotion} value={`− ${rs(order.promotion_discount_amount)}`} />
        ) : null}
        {Number(order.discount_amount) > 0 ? (
          <SummaryRow label={t.checkout.coupon} value={`− ${rs(order.discount_amount)}`} />
        ) : null}
        {Number(order.loyalty_discount_amount) > 0 ? (
          <SummaryRow label="Points discount" value={`− ${rs(order.loyalty_discount_amount)}`} />
        ) : null}
        {Number(order.wallet_amount_used) > 0 ? (
          <SummaryRow label={t.loyalty.walletPaid} value={`− ${rs(order.wallet_amount_used)}`} />
        ) : null}
      </div>

      <div className="mt-3 flex justify-between border-t border-[#F1EAE6] pt-3 text-[15.5px] font-bold">
        <span className="text-ink">{t.account.total}</span>
        <span className="text-accent">Rs. {order.total.toLocaleString()}</span>
      </div>
    </div>
  );
}
