import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { getDropshipTracking, type DropshipTracking } from "@kmo/shared/api";

// A dropship customer's tracking page. Opened from the link their seller sends;
// it shows where the parcel is and what to pay, never prices behind it or the vendor.

export const metadata: Metadata = { title: { absolute: "Track your order" }, robots: { index: false, follow: false } };

async function load(code: string): Promise<DropshipTracking | null | undefined> {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  });
  try {
    return await getDropshipTracking(supabase, code);
  } catch {
    return undefined;
  }
}

const STEPS = ["Order placed", "Confirmed", "Packed", "On the way", "Delivered"];

/** Where the order is, as a step 0–4, or a closed state. */
function stage(t: DropshipTracking): { step: number; closed?: string } {
  if (t.status === "rejected" || t.status === "cancelled") return { step: 0, closed: "This order was cancelled." };
  if (t.status !== "approved" || !t.parcels.length) return { step: 0 };
  const s = t.parcels.map((p) => p.status);
  if (s.every((x) => x === "cancelled")) return { step: 0, closed: "This order was cancelled." };
  if (s.some((x) => x === "returned")) return { step: 3, closed: "This parcel was returned." };
  if (s.every((x) => x === "delivered" || x === "cancelled")) return { step: 4 };
  if (s.some((x) => x === "shipped" || x === "out_for_delivery")) return { step: 3 };
  if (s.some((x) => x === "ready_to_ship" || x === "processing")) return { step: 2 };
  return { step: 1 };
}

const rs = (n: number) => `Rs. ${Math.round(Number(n)).toLocaleString("en-PK")}`;

export default async function TrackPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await load(code);
  if (t === null) notFound();
  if (!t) return <p className="mx-auto max-w-md p-8 text-center text-sm text-muted">Tracking could not load. Please refresh.</p>;
  const { step, closed } = stage(t);
  const tracking = t.parcels.find((p) => p.tracking_id);
  const expected = t.parcels.find((p) => p.expected)?.expected;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-4 bg-background px-4 py-6">
      <div>
        <p className="text-sm text-muted">{t.from ?? "Your order"}</p>
        <h1 className="text-xl font-bold text-ink-dark">Order {t.order_number}</h1>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-5">
        {closed ? <p className="mb-3 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">{closed}</p> : null}
        <ol className="flex flex-col gap-3">
          {STEPS.map((label, i) => {
            const done = !closed && i <= step;
            return (
              <li key={label} className="flex items-center gap-3">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${done ? "bg-success text-white" : "bg-surface-alt text-muted"}`}>
                  {done ? "✓" : i + 1}
                </span>
                <span className={`text-sm ${i === step && !closed ? "font-bold text-ink-dark" : done ? "text-ink" : "text-muted"}`}>{label}</span>
              </li>
            );
          })}
        </ol>
        {expected && !closed && step < 4 ? (
          <p className="mt-4 text-sm text-ink">Expected by <b>{new Date(expected).toLocaleDateString("en-PK", { day: "numeric", month: "short" })}</b></p>
        ) : null}
        {tracking?.tracking_id ? <p className="mt-2 text-xs text-muted">Courier tracking number: {tracking.tracking_id}</p> : null}
      </div>

      <div className="rounded-2xl border border-border bg-surface p-5">
        <p className="mb-2 text-sm font-bold text-ink-dark">In this order</p>
        {t.items.map((i, k) => (
          <p key={k} className="text-sm text-ink">
            {i.quantity} × {i.name}
            {i.option ? <span className="text-muted"> ({i.option})</span> : null}
          </p>
        ))}
        {Number(t.cod_amount) > 0 && !closed && step < 4 ? (
          <p className="mt-3 border-t border-border pt-3 text-sm text-ink">
            Pay <b>{rs(t.cod_amount)}</b> in cash when the parcel arrives.
          </p>
        ) : null}
      </div>
    </main>
  );
}
