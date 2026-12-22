import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@kmo/shared/auth";
import { dropshipOrderMoney, getMyDeliveryQuote, getMyDropshipRates, getMyDropshipper, placeDropshipOrder, setDropshipShipAs } from "@kmo/shared/api";
import { supabase } from "../lib/supabase";
import { rs } from "../lib/format";
import { clearDraft, removeDraftLine, updateDraftLine, useDraftOrder } from "../lib/draft-order";

const input = "rounded-lg border border-border bg-surface px-3 py-2.5 text-[14px] outline-none focus:border-primary-light";

export function NewOrderPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const lines = useDraftOrder();
  const { data: me } = useQuery({
    queryKey: ["my-dropshipper", user?.id],
    queryFn: () => getMyDropshipper(supabase, user!.id),
    enabled: !!user,
  });
  const { data: rates } = useQuery({
    queryKey: ["my-dropship-rates", me?.commission_rate, me?.delivery_fee],
    queryFn: () => getMyDropshipRates(supabase, me!),
    enabled: !!me,
  });

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [area, setArea] = useState("");
  const [city, setCity] = useState("Karachi");
  const [notes, setNotes] = useState("");
  const [method, setMethod] = useState<"cod" | "advance">("cod");
  const [custDelivery, setCustDelivery] = useState("0");
  const [shipAs, setShipAs] = useState<"kmo" | "store" | null>(null);
  const defShip = ((me as { ship_as_default?: "kmo" | "store" } | undefined)?.ship_as_default ?? "kmo") as "kmo" | "store";
  const ship = shipAs ?? defShip;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // KMO's delivery for this city and these items' weight (the same rules the order uses).
  const quoteItems = lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity }));
  const { data: quotedFee } = useQuery({
    queryKey: ["my-delivery-quote", city.trim().toLowerCase(), quoteItems],
    queryFn: () => getMyDeliveryQuote(supabase, city.trim(), quoteItems),
    enabled: !!me && lines.length > 0 && city.trim().length > 1,
    staleTime: 60_000,
  });

  if (lines.length === 0) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-6">
        <p className="text-sm text-muted">Your order is empty. Open a product and press "Order now".</p>
        <Link to="/" className="text-sm font-semibold text-primary">← Browse products</Link>
      </div>
    );
  }

  const cd = Math.max(0, Number(custDelivery) || 0);
  const money = rates ? dropshipOrderMoney(lines, cd, quotedFee == null ? rates : { ...rates, deliveryFee: quotedFee }, method) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    for (const l of lines) {
      if (!(l.sell_price >= l.dropship_price)) return setError(`Your price for "${l.name}" is below your cost.`);
    }
    setBusy(true);
    try {
      const res = await placeDropshipOrder(supabase, {
        customer_name: name,
        customer_phone: phone,
        address_line: address,
        area,
        city,
        notes,
        payment_method: method,
        customer_delivery: cd,
        items: lines.map((l) => ({ product_id: l.product_id, variant_id: l.variant_id, quantity: l.quantity, sell_price: l.sell_price })),
      });
      if (ship !== defShip) {
        try {
          await setDropshipShipAs(supabase, res.id, ship);
        } catch {
          /* the order is placed; the name can be changed on the order */
        }
      }
      clearDraft();
      await queryClient.invalidateQueries({ queryKey: ["my-dropship-orders"] });
      navigate(`/orders?placed=${encodeURIComponent(res.order_number)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't place the order.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex flex-col gap-4">
        {/* Products */}
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
          <p className="text-[15px] font-bold text-ink">Products</p>
          {lines.map((l) => (
            <div key={l.key} className="flex flex-wrap items-center gap-3 border-t border-[#F5F0EE] pt-3 first:border-t-0 first:pt-0">
              <span className="h-14 w-14 shrink-0 overflow-hidden rounded-md bg-surface-alt">
                {l.image ? <img src={l.image} alt="" className="h-full w-full object-cover" /> : null}
              </span>
              <div className="min-w-[160px] flex-1">
                <p className="text-[13px] font-semibold text-ink-dark">{l.name}</p>
                <p className="text-xs text-muted">
                  {l.option ? `${l.option} · ` : ""}your cost {rs(l.dropship_price)}
                </p>
              </div>
              <label className="flex flex-col text-[11px] text-muted">
                Qty
                <input
                  type="number"
                  min={1}
                  value={l.quantity}
                  onChange={(e) => updateDraftLine(l.key, { quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                  className={`${input} w-[70px] py-1.5`}
                />
              </label>
              <label className="flex flex-col text-[11px] text-muted">
                Your price
                <input
                  inputMode="numeric"
                  value={String(l.sell_price)}
                  onChange={(e) => updateDraftLine(l.key, { sell_price: Number(e.target.value) || 0 })}
                  className={`${input} w-[100px] py-1.5`}
                />
              </label>
              <button type="button" onClick={() => removeDraftLine(l.key)} className="text-xs font-semibold text-danger">
                Remove
              </button>
            </div>
          ))}
          <Link to="/" className="text-[13px] font-semibold text-primary">+ Add more products</Link>
        </div>

        {/* Customer */}
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
          <p className="text-[15px] font-bold text-ink">Your customer</p>
          <p className="text-xs text-muted">The parcel goes to this person, from KMO.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <input required placeholder="Customer name" value={name} onChange={(e) => setName(e.target.value)} className={input} />
            <input required placeholder="Phone 03xx xxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} className={input} />
          </div>
          <input required placeholder="House / street / full address" value={address} onChange={(e) => setAddress(e.target.value)} className={input} />
          <div className="grid gap-3 sm:grid-cols-2">
            <input placeholder="Area (optional)" value={area} onChange={(e) => setArea(e.target.value)} className={input} />
            <input required placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} className={input} />
          </div>
          <textarea rows={2} placeholder="Note for KMO (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} className={input} />
        </div>
      </div>

      {/* Payment + summary */}
      <div className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-5">
          <p className="text-[15px] font-bold text-ink">Name on the parcel</p>
          {(["kmo", "store"] as const).map((k) => (
            <label key={k} className="flex cursor-pointer gap-2.5 rounded-lg border p-3" style={{ borderColor: ship === k ? "var(--color-accent)" : "var(--color-border)" }}>
              <input type="radio" name="shipas" checked={ship === k} disabled={k === "store" && !me?.store_name} onChange={() => setShipAs(k)} />
              <span>
                <span className="block text-[13px] font-bold text-ink-dark">{k === "kmo" ? "Karachi Mart Online" : me?.store_name || "Your store name"}</span>
                <span className="block text-xs text-muted">
                  {k === "kmo" ? "Sent as KMO" : me?.store_name ? "Your customer sees your name, not KMO" : "Add your store name in My store first"}
                </span>
              </span>
            </label>
          ))}
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
          <p className="text-[15px] font-bold text-ink">Payment</p>
          {(
            [
              ["cod", "Cash on delivery", "The courier collects from your customer."],
              ["advance", "Advance", "You pay KMO first; message KMO after sending the payment."],
            ] as const
          ).map(([k, label, hint]) => (
            <label key={k} className="flex cursor-pointer gap-2.5 rounded-lg border p-3" style={{ borderColor: method === k ? "var(--color-accent)" : "var(--color-border)" }}>
              <input type="radio" name="method" checked={method === k} onChange={() => setMethod(k)} />
              <span>
                <span className="block text-[13px] font-bold text-ink-dark">{label}</span>
                <span className="block text-xs text-muted">{hint}</span>
              </span>
            </label>
          ))}
          {method === "cod" ? (
            <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-dark">
              Delivery you charge your customer (Rs.)
              <input inputMode="numeric" value={custDelivery} onChange={(e) => setCustDelivery(e.target.value)} className={input} />
              <span className="text-xs font-normal text-muted">
                {cd > 0 ? (
                  `Your customer pays ${rs(cd)} for delivery.`
                ) : (
                  <>
                    <b className="text-success">Delivery is free for your customer.</b> Add an amount only if you want to charge them.
                  </>
                )}
              </span>
            </label>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-surface p-5 text-[13px]">
          <p className="mb-1 text-[15px] font-bold text-ink">Summary</p>
          {money ? (
            <>
              <Row label="Your sale" value={rs(money.sale)} />
              {method === "cod" && cd > 0 ? <Row label="Delivery from customer" value={rs(cd)} /> : null}
              <Row label="Product cost" value={`− ${rs(money.cost)}`} />
              <Row label="KMO delivery (you pay)" value={money.deliveryFee > 0 ? `− ${rs(money.deliveryFee)}` : "Free"} />
              <Row label={`KMO commission (${rates!.commissionRate}%)`} value={`− ${rs(money.commission)}`} />
              <div className="my-1 border-t border-border" />
              <Row label="Your profit" value={rs(money.profit)} strong tone={money.profit >= 0 ? "success" : "danger"} />
              {method === "cod" ? (
                <p className="mt-1 text-xs text-muted">Courier collects {rs(money.codAmount)} from your customer. Profit is added after delivery.</p>
              ) : (
                <p className="mt-1 text-xs text-muted">
                  Send KMO <b>{rs(money.payToKmo)}</b>, then message KMO. Your order moves once KMO confirms the payment.
                </p>
              )}
            </>
          ) : (
            <p className="text-muted">Loading…</p>
          )}
        </div>

        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <button type="submit" disabled={busy} className="rounded-[10px] bg-accent px-3 py-3.5 text-[15px] font-bold text-white disabled:opacity-60">
          {busy ? "Placing order…" : "Place order"}
        </button>
      </div>
    </form>
  );
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: "success" | "danger" }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={strong ? "font-bold text-ink-dark" : "text-muted"}>{label}</span>
      <span className={`${strong ? "text-[15px] font-extrabold" : "font-semibold text-ink-dark"} ${tone === "success" ? "text-success" : tone === "danger" ? "text-danger" : ""}`}>
        {value}
      </span>
    </div>
  );
}
