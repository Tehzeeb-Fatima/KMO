import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@kmo/shared/auth";
import { removeStoreItem, setStoreItem, STORE_BASE_URL } from "@kmo/shared/api";
import { useMe, useStoreItems } from "../lib/ds";
import { postCaption } from "../lib/post-kit";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getDropshipProduct } from "@kmo/shared/api";
import { supabase } from "../lib/supabase";
import { downloadFile, fileExt, safeName } from "../lib/download";
import { rs } from "../lib/format";
import { addDraftLine } from "../lib/draft-order";

export function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const { data: p, isLoading, error } = useQuery({
    queryKey: ["dropship-product", id],
    queryFn: () => getDropshipProduct(supabase, id!),
    enabled: !!id,
  });
  const [active, setActive] = useState(0);
  const [downloading, setDownloading] = useState(false);

  if (isLoading) return <p className="text-sm text-muted">Loading…</p>;
  if (error) return <p className="text-sm text-danger">{(error as Error).message}</p>;
  if (!p) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">This product is no longer available for dropshipping.</p>
        <Link to="/" className="text-sm font-semibold text-primary">← Back to products</Link>
      </div>
    );
  }

  const profit = Number(p.price) - Number(p.dropship_price);
  const base = safeName(p.name);

  async function downloadAll() {
    setDownloading(true);
    for (let i = 0; i < p!.images.length; i++) {
      await downloadFile(p!.images[i], `${base}-${i + 1}.${fileExt(p!.images[i])}`);
    }
    setDownloading(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <Link to="/" className="text-sm font-semibold text-primary">← Back to products</Link>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Photos */}
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
          <div className="aspect-square overflow-hidden rounded-lg bg-surface-alt">
            {p.images[active] ? <img src={p.images[active]} alt="" className="h-full w-full object-contain" /> : null}
          </div>
          {p.images.length > 1 ? (
            <div className="flex flex-wrap gap-2">
              {p.images.map((url, i) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setActive(i)}
                  className="h-16 w-16 overflow-hidden rounded-md border-2"
                  style={{ borderColor: i === active ? "var(--color-accent)" : "transparent" }}
                >
                  <img src={url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {p.images[active] ? (
              <button
                type="button"
                onClick={() => void downloadFile(p.images[active], `${base}-${active + 1}.${fileExt(p.images[active])}`)}
                className="rounded-lg border border-border px-3.5 py-2 text-[13px] font-semibold text-ink"
              >
                Download this photo
              </button>
            ) : null}
            {p.images.length > 1 ? (
              <button
                type="button"
                onClick={() => void downloadAll()}
                disabled={downloading}
                className="rounded-lg bg-primary px-3.5 py-2 text-[13px] font-bold text-white disabled:opacity-60"
              >
                {downloading ? "Downloading…" : `Download all ${p.images.length} photos`}
              </button>
            ) : null}
            {p.video_url ? (
              <a href={p.video_url} target="_blank" rel="noreferrer" className="rounded-lg border border-border px-3.5 py-2 text-[13px] font-semibold text-ink">
                Open video
              </a>
            ) : null}
          </div>
        </div>

        {/* Details */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-5">
            {p.category_name ? <span className="text-xs text-muted">{p.category_name}</span> : null}
            <h1 className="text-[18px] font-bold text-ink-dark">{p.name}</h1>
            <div className="mt-1 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-surface-alt p-2.5">
                <p className="text-[11px] text-muted">Your cost</p>
                <p className="text-[15px] font-extrabold text-primary">{rs(p.dropship_price)}</p>
              </div>
              <div className="rounded-lg bg-surface-alt p-2.5">
                <p className="text-[11px] text-muted">Suggested price</p>
                <p className="text-[15px] font-extrabold text-ink-dark">{rs(p.price)}</p>
              </div>
              <div className="rounded-lg bg-surface-alt p-2.5">
                <p className="text-[11px] text-muted">Your profit</p>
                <p className="text-[15px] font-extrabold text-success">{profit > 0 ? rs(profit) : "—"}</p>
              </div>
            </div>
            <p className="text-xs text-muted">
              You can sell at any price; your profit is your price minus your cost. If KMO charges you for delivery,
              the order shows it.
            </p>
            <p className="rounded-lg bg-surface-alt px-3 py-2.5 text-[13px] text-ink-dark">
              <b className="text-success">Delivery is free for your customer.</b> They pay only your price, unless you
              add a delivery charge in the order.
            </p>
            <p className="text-[13px] text-ink-dark">
              Stock:{" "}
              <b>{p.stock_quantity === null ? "Available" : p.stock_quantity <= 0 ? "Out of stock" : `${p.stock_quantity} available`}</b>
            </p>
            {p.variants.length ? (
              <div className="flex flex-col gap-1">
                <p className="text-[13px] font-semibold text-ink-dark">Options</p>
                <div className="flex flex-wrap gap-1.5">
                  {p.variants.map((v, i) => (
                    <span key={i} className="rounded-full border border-border px-2.5 py-1 text-[12px] text-ink">
                      {v.option_value}
                      <span className="text-muted"> · {v.stock_quantity <= 0 ? "out" : v.stock_quantity}</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <AddToOrder product={p} />

          <StoreBox product={p} />

          <ReadyPost product={p} />
        </div>
      </div>
    </div>
  );
}

function AddToOrder({ product: p }: { product: NonNullable<Awaited<ReturnType<typeof getDropshipProduct>>> }) {
  const navigate = useNavigate();
  const [variantId, setVariantId] = useState<string>("");
  const [qty, setQty] = useState(1);
  // empty: the dropshipper writes their own price
  const [sell, setSell] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const variant = p.variants.find((v) => v.id === variantId) ?? null;
  const stock = variant ? variant.stock_quantity : p.stock_quantity;

  function add(goToOrder: boolean) {
    setError(null);
    const sellPrice = Number(sell);
    if (!sellPrice) return setError("Write your selling price first.");
    if (p.variants.length && !variant) return setError("Pick an option first.");
    if (!(qty >= 1)) return setError("Enter a quantity.");
    if (stock !== null && stock < qty) return setError(`Only ${Math.max(stock, 0)} in stock.`);
    if (!(sellPrice >= Number(p.dropship_price))) return setError(`Your price can't be below your cost (${rs(p.dropship_price)}).`);
    addDraftLine({
      product_id: p.id,
      variant_id: variant?.id ?? null,
      name: p.name,
      option: variant?.option_value ?? null,
      image: p.images[0] ?? null,
      quantity: qty,
      dropship_price: Number(p.dropship_price),
      sell_price: sellPrice,
    });
    if (goToOrder) navigate("/new-order");
    else {
      setAdded(true);
      setTimeout(() => setAdded(false), 2000);
    }
  }

  const profit = (Number(sell) - Number(p.dropship_price)) * qty;
  return (
    <div className="flex flex-col gap-3 rounded-xl border-2 border-accent/40 bg-surface p-5">
      <p className="text-[14px] font-bold text-ink-dark">Order this for a customer</p>
      {p.variants.length ? (
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-dark">
          Option
          <select
            value={variantId}
            onChange={(e) => setVariantId(e.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-[14px] font-normal"
          >
            <option value="">Choose…</option>
            {p.variants.map((v) => (
              <option key={v.id} value={v.id} disabled={v.stock_quantity <= 0}>
                {v.option_value}
                {v.stock_quantity <= 0 ? " (out of stock)" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-dark">
          Quantity
          <input
            type="number"
            min={1}
            value={qty}
            onChange={(e) => setQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-[14px] font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-dark">
          Your selling price (each)
          <input
            inputMode="numeric"
            placeholder="Write your price"
            value={sell}
            onChange={(e) => setSell(e.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-[14px] font-normal"
          />
        </label>
      </div>
      <p className="text-xs text-muted">
        Margin on this line:{" "}
        <b className={!sell ? "text-muted" : profit > 0 ? "text-success" : "text-danger"}>{sell ? rs(profit) : "—"}</b> (before delivery and KMO
        commission)
      </p>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => add(true)} className="rounded-lg bg-accent px-4 py-2 text-[13px] font-bold text-white">
          Order now
        </button>
        <button type="button" onClick={() => add(false)} className="rounded-lg border border-border px-4 py-2 text-[13px] font-semibold text-ink">
          {added ? "Added ✓" : "Add to order, keep browsing"}
        </button>
      </div>
    </div>
  );
}

type Product = NonNullable<Awaited<ReturnType<typeof getDropshipProduct>>>;

/** Put the product on the dropshipper's own store page, at their price. */
function StoreBox({ product: p }: { product: Product }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const me = useMe();
  const items = useStoreItems();
  const mine = items.data?.find((x) => x.product_id === p.id);
  const [price, setPrice] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const value = price || (mine ? String(mine.sell_price) : "");
  const refresh = () => qc.invalidateQueries({ queryKey: ["dropship-store-items"] });
  const save = useMutation({
    mutationFn: async () => {
      const n = Number(value);
      if (!n) throw new Error("Write your price first.");
      if (n < Number(p.dropship_price)) throw new Error(`Your price can't be below your cost (${rs(p.dropship_price)}).`);
      await setStoreItem(supabase, user!.id, p.id, n);
    },
    onSuccess: () => {
      setMsg(mine ? "Price updated ✓" : "Added to your store ✓");
      setPrice("");
      void refresh();
    },
    onError: (e) => setMsg((e as Error).message),
  });
  const remove = useMutation({
    mutationFn: () => removeStoreItem(supabase, user!.id, p.id),
    onSuccess: () => {
      setMsg("Removed from your store");
      void refresh();
    },
  });
  const store = me.data;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-5">
      <p className="text-[14px] font-bold text-ink-dark">Your store</p>
      {!store?.store_slug ? (
        <p className="text-[13px] text-muted">
          Make your own store page first in{" "}
          <Link to="/store" className="font-semibold text-primary">
            My store
          </Link>
          .
        </p>
      ) : (
        <>
          {mine ? (
            <p className="text-[13px] text-ink">
              In your store at <b>{rs(mine.sell_price)}</b>
              {store.store_on ? (
                <>
                  {" · "}
                  <a className="font-semibold text-primary" href={`${STORE_BASE_URL}${store.store_slug}?p=${p.id}`} target="_blank" rel="noreferrer">
                    Open
                  </a>
                </>
              ) : (
                <span className="text-muted"> · your store is closed</span>
              )}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <input
              inputMode="numeric"
              placeholder="Your store price"
              value={value}
              onChange={(e) => setPrice(e.target.value)}
              className="w-40 rounded-lg border border-border bg-surface px-3 py-2 text-[14px]"
            />
            <button
              type="button"
              disabled={save.isPending}
              onClick={() => save.mutate()}
              className="rounded-lg bg-primary px-4 py-2 text-[13px] font-bold text-white disabled:opacity-60"
            >
              {mine ? "Update price" : "Add to my store"}
            </button>
            {mine ? (
              <button type="button" onClick={() => remove.mutate()} className="rounded-lg border border-border px-4 py-2 text-[13px] font-semibold text-danger">
                Remove
              </button>
            ) : null}
          </div>
          {msg ? <p className="text-[13px] text-muted">{msg}</p> : null}
        </>
      )}
    </div>
  );
}

/** A ready caption (English or Urdu) with the photos, to post or send. */
function ReadyPost({ product: p }: { product: Product }) {
  const me = useMe();
  const items = useStoreItems();
  const mine = items.data?.find((x) => x.product_id === p.id);
  const [lang, setLang] = useState<"en" | "ur">("en");
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const store = me.data;
  const link = mine && store?.store_on && store.store_slug ? `${STORE_BASE_URL}${store.store_slug}?p=${p.id}` : null;
  const price = mine ? Number(mine.sell_price) : Number(p.price);
  const text = postCaption(p, price, lang, link);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  }

  // Phones can share photos and text together; computers get the text only.
  async function share() {
    setNote(null);
    try {
      const files = await Promise.all(
        p.images.slice(0, 10).map(async (u, i) => {
          const b = await (await fetch(u)).blob();
          return new File([b], `${safeName(p.name)}-${i + 1}.${fileExt(u)}`, { type: b.type || "image/jpeg" });
        }),
      );
      if (navigator.canShare?.({ files, text })) {
        await navigator.share({ files, text });
        return;
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
    await copy();
    setNote("Text copied. This browser can't share photos: download them above and attach them.");
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[14px] font-bold text-ink-dark">Ready post</p>
        <div className="flex gap-1">
          {(["en", "ur"] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLang(l)}
              className={`rounded-full px-3 py-1 text-[12px] font-bold ${lang === l ? "bg-primary text-white" : "border border-border text-ink"}`}
            >
              {l === "en" ? "English" : "اردو"}
            </button>
          ))}
        </div>
      </div>
      <p className="text-[12px] text-muted">
        {mine ? "Uses your store price and link." : "Uses the suggested price. Add it to your store to use your own price and link."}
      </p>
      <pre
        dir={lang === "ur" ? "rtl" : "ltr"}
        className="max-h-[260px] overflow-auto whitespace-pre-wrap rounded-lg bg-surface-alt p-3 font-sans text-[13px] text-ink"
      >
        {text}
      </pre>
      <div className="flex flex-wrap gap-2">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noreferrer"
          className="rounded-lg bg-[#25D366] px-3.5 py-2 text-[13px] font-bold text-white"
        >
          Send text on WhatsApp
        </a>
        <button type="button" onClick={() => void share()} className="rounded-lg bg-accent px-3.5 py-2 text-[13px] font-bold text-white">
          Share photos + text
        </button>
        <button type="button" onClick={() => void copy()} className="rounded-lg border border-border px-3.5 py-2 text-[13px] font-semibold text-ink">
          {copied ? "Copied ✓" : "Copy text"}
        </button>
      </div>
      {note ? <p className="text-[12.5px] text-muted">{note}</p> : null}
    </div>
  );
}
