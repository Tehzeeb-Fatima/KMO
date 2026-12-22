"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { placeStoreOrder, type Store, type StoreProduct } from "@kmo/shared/api";
import { cdnImage } from "@kmo/shared/lib";
import { supabase } from "@/lib/supabase";

const rs = (n: number) => `Rs. ${Math.round(Number(n)).toLocaleString("en-PK")}`;

interface Line {
  product_id: string;
  variant_id: string | null;
  quantity: number;
}

/** A dropshipper's store: their products at their prices, a cart and a cash-on-delivery order form. */
export function StoreView({ store }: { store: Store }) {
  const router = useRouter();
  const params = useSearchParams();
  const openId = params.get("p");
  const open = store.items.find((i) => i.id === openId) ?? null;
  const cartKey = `kmo-store-cart:${store.slug}`;

  const [cart, setCart] = useState<Line[]>([]);
  const [checkout, setCheckout] = useState(false);
  const [done, setDone] = useState<{ order_number: string; total: number } | null>(null);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(cartKey) ?? "[]") as Line[];
      // only products still in the store
      setCart(saved.filter((l) => store.items.some((i) => i.id === l.product_id)));
    } catch {
      /* a broken saved cart starts empty */
    }
  }, [cartKey, store.items]);
  const saveCart = (next: Line[]) => {
    setCart(next);
    localStorage.setItem(cartKey, JSON.stringify(next));
  };

  const show = (id: string | null) => {
    router.push(id ? `?p=${id}` : "?", { scroll: true });
  };

  const total = cart.reduce((s, l) => s + (store.items.find((i) => i.id === l.product_id)?.price ?? 0) * l.quantity, 0);
  const count = cart.reduce((s, l) => s + l.quantity, 0);

  if (done) {
    return (
      <Shell name={store.name}>
        <div className="mx-auto mt-10 flex max-w-md flex-col items-center gap-3 rounded-2xl border border-border bg-surface p-8 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-success/15 text-2xl text-success">✓</span>
          <h1 className="text-xl font-bold text-ink-dark">Order placed</h1>
          <p className="text-sm text-muted">
            Your order number is <b className="text-ink-dark">{done.order_number}</b>. You pay <b className="text-ink-dark">{rs(done.total)}</b>{" "}
            in cash when the parcel arrives. We will call you to confirm.
          </p>
          <button type="button" onClick={() => { setDone(null); show(null); }} className="mt-2 rounded-full border border-primary px-5 py-2 text-sm font-semibold text-primary">
            Back to the store
          </button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell name={store.name} count={count} onCart={() => setCheckout(true)}>
      {open ? (
        <ProductView
          key={open.id}
          p={open}
          onBack={() => show(null)}
          onAdd={(line, buyNow) => {
            const same = cart.find((l) => l.product_id === line.product_id && l.variant_id === line.variant_id);
            saveCart(
              same
                ? cart.map((l) => (l === same ? { ...l, quantity: Math.min(20, l.quantity + line.quantity) } : l))
                : [...cart, line],
            );
            if (buyNow) setCheckout(true);
          }}
        />
      ) : store.items.length === 0 ? (
        <p className="mt-10 text-center text-sm text-muted">No products here yet. Please check again soon.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {store.items.map((p) => {
            const out = soldOut(p);
            return (
              <button key={p.id} type="button" onClick={() => show(p.id)} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface text-left">
                <span className="relative block aspect-square bg-surface-alt">
                  {p.images[0] ? <img src={cdnImage(p.images[0], 500)} alt={p.name} loading="lazy" className="h-full w-full object-cover" /> : null}
                  {out ? <span className="absolute left-2 top-2 rounded-full bg-danger px-2 py-0.5 text-[11px] font-bold text-white">Sold out</span> : null}
                </span>
                <span className="flex flex-col gap-1 p-3">
                  <span className="line-clamp-2 text-[13px] font-semibold text-ink-dark">{p.name}</span>
                  <span className="text-[15px] font-extrabold text-primary">{rs(p.price)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {checkout ? (
        <Checkout
          store={store}
          cart={cart}
          total={total}
          onChange={saveCart}
          onClose={() => setCheckout(false)}
          onDone={(r) => {
            saveCart([]);
            setCheckout(false);
            setDone(r);
          }}
        />
      ) : null}
    </Shell>
  );
}

function soldOut(p: StoreProduct) {
  if (p.variants.length) return p.variants.every((v) => v.stock_quantity !== null && v.stock_quantity <= 0);
  return p.stock_quantity !== null && p.stock_quantity <= 0;
}

function Shell({ name, count = 0, onCart, children }: { name: string; count?: number; onCart?: () => void; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <p className="truncate text-[17px] font-bold text-ink-dark">{name}</p>
          {onCart ? (
            <button type="button" onClick={onCart} disabled={!count} className="shrink-0 rounded-full bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
              Cart{count ? ` (${count})` : ""}
            </button>
          ) : null}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">{children}</main>
      <p className="pb-6 text-center text-xs text-muted">Cash on delivery · Delivery in 3–5 working days</p>
    </div>
  );
}

function ProductView({ p, onBack, onAdd }: { p: StoreProduct; onBack: () => void; onAdd: (l: Line, buyNow: boolean) => void }) {
  const [at, setAt] = useState(0);
  const [variant, setVariant] = useState<string | null>(p.variants.length === 1 ? p.variants[0].id : null);
  const [qty, setQty] = useState(1);
  const [msg, setMsg] = useState<string | null>(null);
  const v = p.variants.find((x) => x.id === variant);
  const left = v ? v.stock_quantity : p.variants.length ? null : p.stock_quantity;
  const out = soldOut(p) || (v ? v.stock_quantity !== null && v.stock_quantity <= 0 : false);
  const add = (buyNow: boolean) => {
    if (p.variants.length && !v) return setMsg("Choose an option first.");
    setMsg(buyNow ? null : "Added to your cart.");
    onAdd({ product_id: p.id, variant_id: v?.id ?? null, quantity: qty }, buyNow);
  };

  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={onBack} className="self-start text-sm font-semibold text-primary">
        ← All products
      </button>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <div className="aspect-square overflow-hidden rounded-2xl border border-border bg-surface">
            {p.images[at] ? <img src={cdnImage(p.images[at], 1000)} alt={p.name} className="h-full w-full object-contain" /> : null}
          </div>
          {p.images.length > 1 ? (
            <div className="flex flex-wrap gap-2">
              {p.images.map((u, i) => (
                <button key={`${i}-${u}`} type="button" onClick={() => setAt(i)} aria-label={`Photo ${i + 1}`} className={`h-16 w-16 overflow-hidden rounded-lg border-2 ${i === at ? "border-accent" : "border-transparent"}`}>
                  <img src={cdnImage(u, 160)} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          ) : null}
          {p.video_url ? (
            <a href={p.video_url} target="_blank" rel="noreferrer" className="self-start text-sm font-semibold text-primary">
              ▶ Watch the video
            </a>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
          <h1 className="text-xl font-bold text-ink-dark">{p.name}</h1>
          <p className="text-2xl font-extrabold text-primary">{rs(p.price)}</p>
          <p className="text-xs text-muted">Cash on delivery. Pay when the parcel arrives.</p>
          {p.variants.length ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-semibold text-ink-dark">{p.variants[0].option_name}</p>
              <div className="flex flex-wrap gap-2">
                {p.variants.map((x) => {
                  const none = x.stock_quantity !== null && x.stock_quantity <= 0;
                  return (
                    <button
                      key={x.id}
                      type="button"
                      disabled={none}
                      onClick={() => { setVariant(x.id); setQty(1); setMsg(null); }}
                      className={`rounded-full border px-3.5 py-1.5 text-sm ${x.id === variant ? "border-accent bg-accent text-white" : "border-border text-ink"} disabled:opacity-40 disabled:line-through`}
                    >
                      {x.option_value}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-ink-dark">Quantity</span>
            <button type="button" aria-label="Less" onClick={() => setQty(Math.max(1, qty - 1))} className="h-9 w-9 rounded-full border border-border text-lg">−</button>
            <span className="w-6 text-center font-bold">{qty}</span>
            <button type="button" aria-label="More" onClick={() => setQty(Math.min(left ?? 20, 20, qty + 1))} className="h-9 w-9 rounded-full border border-border text-lg">+</button>
          </div>
          {msg ? <p className="text-sm text-primary">{msg}</p> : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" disabled={out} onClick={() => add(true)} className="flex-1 rounded-full bg-accent px-5 py-3 font-bold text-white disabled:opacity-40">
              {out ? "Sold out" : "Order now"}
            </button>
            {out ? null : (
              <button type="button" onClick={() => add(false)} className="flex-1 rounded-full border border-primary px-5 py-3 font-semibold text-primary">
                Add to cart
              </button>
            )}
          </div>
          {p.description ? <p className="whitespace-pre-line pt-2 text-sm text-ink">{p.description}</p> : null}
          {p.description_ur ? (
            <p dir="rtl" lang="ur" className="whitespace-pre-line font-[family-name:var(--font-noto-nastaliq-urdu)] text-[15px] leading-9 text-ink">
              {p.description_ur}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Checkout({
  store,
  cart,
  total,
  onChange,
  onClose,
  onDone,
}: {
  store: Store;
  cart: Line[];
  total: number;
  onChange: (c: Line[]) => void;
  onClose: () => void;
  onDone: (r: { order_number: string; total: number }) => void;
}) {
  const [f, setF] = useState({ customer_name: "", customer_phone: "", address_line: "", area: "", city: "Karachi", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lines = useMemo(
    () =>
      cart.map((l) => {
        const p = store.items.find((i) => i.id === l.product_id)!;
        return { l, p, option: p.variants.find((x) => x.id === l.variant_id)?.option_value ?? null };
      }),
    [cart, store.items],
  );
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!f.customer_name.trim() || !f.address_line.trim() || !f.city.trim()) return setError("Enter your name, address and city.");
    if (!/^(\+?92|0)3\d{9}$/.test(f.customer_phone.replace(/[\s-]/g, ""))) return setError("Enter a mobile number like 03001234567.");
    setBusy(true);
    try {
      const r = await placeStoreOrder(supabase, store.slug, { ...f, items: cart });
      onDone(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't place the order. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const input = "w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-[15px] outline-none focus:border-primary";
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-t-2xl bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-2xl"
      >
        <div className="flex items-center justify-between">
          <p className="text-lg font-bold text-ink-dark">Your order</p>
          <button type="button" onClick={onClose} aria-label="Close" className="text-2xl leading-none text-muted">×</button>
        </div>
        {lines.map(({ l, p, option }, i) => (
          <div key={`${l.product_id}-${l.variant_id}`} className="flex items-center gap-3 border-b border-border pb-3">
            {p.images[0] ? <img src={cdnImage(p.images[0], 120)} alt="" className="h-14 w-14 rounded-lg object-cover" /> : null}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink-dark">{p.name}</p>
              <p className="text-xs text-muted">
                {option ? `${option} · ` : ""}
                {l.quantity} × {rs(p.price)}
              </p>
            </div>
            <button type="button" onClick={() => onChange(cart.filter((_, j) => j !== i))} className="text-xs font-semibold text-danger">
              Remove
            </button>
          </div>
        ))}
        <p className="flex justify-between text-base font-bold text-ink-dark">
          <span>Total (cash on delivery)</span>
          <span>{rs(total)}</span>
        </p>
        {cart.length ? (
          <>
            <input className={input} placeholder="Your name" value={f.customer_name} onChange={set("customer_name")} autoComplete="name" />
            <input className={input} placeholder="Mobile number (03001234567)" inputMode="tel" value={f.customer_phone} onChange={set("customer_phone")} autoComplete="tel" />
            <textarea className={input} rows={2} placeholder="House, street, block" value={f.address_line} onChange={set("address_line")} autoComplete="street-address" />
            <div className="grid grid-cols-2 gap-2">
              <input className={input} placeholder="Area" value={f.area} onChange={set("area")} />
              <input className={input} placeholder="City" value={f.city} onChange={set("city")} />
            </div>
            <input className={input} placeholder="Note (optional)" value={f.notes} onChange={set("notes")} />
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            <button type="submit" disabled={busy} className="rounded-full bg-accent px-5 py-3 font-bold text-white disabled:opacity-50">
              {busy ? "Placing order…" : `Place order · ${rs(total)}`}
            </button>
          </>
        ) : (
          <p className="text-sm text-muted">Your cart is empty.</p>
        )}
      </form>
    </div>
  );
}
