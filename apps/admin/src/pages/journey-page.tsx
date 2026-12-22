import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";

const CUSTOMER_URL = import.meta.env.VITE_CUSTOMER_URL ?? "https://karachimartonline.com";

type Step = "visit" | "product_view" | "add_to_cart" | "checkout_view" | "order_placed";

const STEP_LABEL: Record<Step, string> = {
  visit: "Visited site",
  product_view: "Viewed a product",
  add_to_cart: "Added to cart",
  checkout_view: "Opened checkout",
  order_placed: "Placed order",
};

const STEP_COLOR: Record<Step, string> = {
  visit: "var(--color-muted)",
  product_view: "var(--color-primary-light)",
  add_to_cart: "var(--color-warning)",
  checkout_view: "var(--color-danger)",
  order_placed: "var(--color-success)",
};

type FunnelRow = { step: Step; visitors: number };
type VisitorRow = {
  visitor_id: string;
  user_id: string | null;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  first_seen: string;
  last_seen: string;
  furthest_step: Step;
  products_viewed: number;
  events: number;
};
type TimelineRow = {
  event: Step;
  created_at: string;
  product_id: string | null;
  product_name: string | null;
  product_slug: string | null;
};

// These functions aren't in the generated types yet, hence the casts.
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name as never, args as never);
  if (error) throw error;
  return data as T;
}

function when(iso: string) {
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function whatsappLink(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `92${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}

/** Admin: how far website visitors got (visit → product → cart → checkout →
 *  order). Kept for 14 days. */
export function JourneyPage() {
  const [days, setDays] = useState(7);
  const [filter, setFilter] = useState<"all" | "abandoned" | "known">("abandoned");
  const [open, setOpen] = useState<string | null>(null);

  const { data: funnel } = useQuery({
    queryKey: ["journey-funnel", days],
    queryFn: () => rpc<FunnelRow[]>("admin_journey_funnel", { p_days: days }),
  });
  const { data: visitors, isLoading, error } = useQuery({
    queryKey: ["journey-visitors", days],
    queryFn: () => rpc<VisitorRow[]>("admin_journey_visitors", { p_days: days, p_limit: 500 }),
  });

  const top = Number(funnel?.[0]?.visitors ?? 0);
  const shown = (visitors ?? []).filter((v) => {
    if (filter === "abandoned") return v.furthest_step === "add_to_cart" || v.furthest_step === "checkout_view";
    if (filter === "known") return !!(v.full_name || v.phone || v.email);
    return true;
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {[1, 7, 14].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDays(d)}
            className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-bold ${days === d ? "bg-primary text-white" : "border border-border bg-surface text-ink"}`}
          >
            {d === 1 ? "Today (24h)" : `${d} days`}
          </button>
        ))}
        <span className="text-xs text-muted">Visits are kept for 14 days, then deleted automatically.</span>
      </div>

      {/* Funnel */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(funnel ?? []).map((f, i) => {
          const n = Number(f.visitors);
          const prev = i > 0 ? Number(funnel![i - 1].visitors) : null;
          return (
            <div key={f.step} className="flex flex-col gap-1 rounded-xl border border-border bg-surface p-4">
              <span className="text-[11.5px] font-semibold text-muted">{STEP_LABEL[f.step]}</span>
              <span className="text-[24px] font-bold text-ink-dark">{n.toLocaleString()}</span>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-alt">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${top ? Math.max(2, (n / top) * 100) : 0}%`, background: STEP_COLOR[f.step] }}
                />
              </div>
              <span className="text-[11px] text-muted">
                {prev ? `${Math.round((n / prev) * 100)}% of previous step` : "visitors"}
              </span>
            </div>
          );
        })}
      </div>

      {/* Visitors */}
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
          <span className="mr-2 text-[14px] font-bold text-ink-dark">Visitors</span>
          {(
            [
              ["abandoned", "Left at cart / checkout"],
              ["known", "Known name / phone"],
              ["all", "All"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`rounded-full px-3 py-1 text-[12px] font-bold ${filter === k ? "bg-accent text-white" : "border border-border text-ink"}`}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto text-xs text-muted">{shown.length} shown</span>
        </div>

        {error ? (
          <p className="p-5 text-sm text-danger">{(error as Error).message}</p>
        ) : isLoading ? (
          <p className="p-5 text-sm text-muted">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="p-5 text-sm text-muted">No visitors here yet.</p>
        ) : (
          shown.map((v) => (
            <div key={v.visitor_id} className="border-t border-[#F5F0EE] px-5 py-3.5 text-[13px] first:border-t-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="min-w-[180px] font-bold text-ink-dark">
                  {v.full_name || v.email || (v.user_id ? "Customer (no name)" : "Guest visitor")}
                  {v.phone ? (
                    <a
                      href={whatsappLink(v.phone)}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-2 text-[11.5px] font-bold text-success"
                    >
                      {v.phone} · WhatsApp
                    </a>
                  ) : null}
                </span>
                <span
                  className="rounded-full px-2.5 py-0.5 text-[11.5px] font-bold text-white"
                  style={{ background: STEP_COLOR[v.furthest_step] }}
                >
                  {STEP_LABEL[v.furthest_step]}
                </span>
                <span className="text-muted">{Number(v.products_viewed)} products viewed</span>
                <span className="text-muted">Last seen {when(v.last_seen)}</span>
                <button
                  type="button"
                  onClick={() => setOpen(open === v.visitor_id ? null : v.visitor_id)}
                  className="ml-auto text-[12px] font-bold text-accent"
                >
                  {open === v.visitor_id ? "Hide journey" : "View journey"}
                </button>
              </div>
              {open === v.visitor_id ? <Timeline visitorId={v.visitor_id} /> : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function Timeline({ visitorId }: { visitorId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["journey-timeline", visitorId],
    queryFn: () => rpc<TimelineRow[]>("admin_journey_timeline", { p_visitor: visitorId }),
  });
  if (isLoading) return <p className="mt-2 text-xs text-muted">Loading…</p>;
  return (
    <ol className="mt-3 flex flex-col gap-1.5 border-l-2 border-border pl-4">
      {(data ?? []).map((e, i) => (
        <li key={i} className="text-[12.5px]">
          <span className="text-muted">{when(e.created_at)}</span>
          {" · "}
          <span className="font-semibold" style={{ color: STEP_COLOR[e.event] }}>
            {STEP_LABEL[e.event]}
          </span>
          {e.product_name ? (
            <>
              {": "}
              <a
                href={`${CUSTOMER_URL}/product/${e.product_slug}`}
                target="_blank"
                rel="noreferrer"
                className="text-ink-dark underline"
              >
                {e.product_name}
              </a>
            </>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
