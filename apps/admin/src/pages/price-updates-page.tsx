import { useCallback, useEffect, useMemo, useState } from "react";
import {
  listPriceProducts,
  listPriceStores,
  submitPriceChanges,
  type NotedPrice,
  type PriceProduct,
  type PriceStore,
} from "@kmo/shared/api";
import { cdnImage } from "@kmo/shared/lib";
import { supabase } from "../lib/supabase";

/**
 * Price updates (also installable on a phone as "KMO Prices"). Pick a store,
 * write new prices while standing in the shop, and send them for approval.
 * Works without internet: the store's product list and every price written
 * down are kept on the phone and sent once there's a connection.
 */

const STORES_KEY = "kmo-prices:stores";
const QUEUE_KEY = "kmo-prices:queue";
const LAST_STORE_KEY = "kmo-prices:last-store";
const productsKey = (vendorId: string) => `kmo-prices:products:${vendorId}`;

interface QueuedPrice extends NotedPrice {
  name: string;
  store: string;
  old_price: number;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full: the in-memory copy still works this session
  }
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** While this page is open, "Add to Home Screen" installs it as its own app. */
function usePricesManifest() {
  useEffect(() => {
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const before = link?.getAttribute("href") ?? null;
    if (!link) {
      link = document.createElement("link");
      link.rel = "manifest";
      document.head.appendChild(link);
    }
    link.href = "/prices.webmanifest";
    return () => {
      if (before) link!.href = before;
      else link!.remove();
    };
  }, []);
}

const money = (n: number) => `Rs. ${Number(n).toLocaleString("en-PK")}`;

export function PriceUpdatesPage() {
  usePricesManifest();
  const online = useOnline();
  const [stores, setStores] = useState<PriceStore[]>(() => read(STORES_KEY, []));
  const [storeId, setStoreId] = useState<string>(() => read(LAST_STORE_KEY, ""));
  const [cached, setCached] = useState<{ at: string; items: PriceProduct[] } | null>(() =>
    storeId ? read(productsKey(storeId), null) : null,
  );
  const [queue, setQueue] = useState<QueuedPrice[]>(() => read(QUEUE_KEY, []));
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const saveQueue = useCallback((next: QueuedPrice[]) => {
    setQueue(next);
    write(QUEUE_KEY, next);
  }, []);

  // Store list: refreshed whenever online, kept for offline use.
  useEffect(() => {
    if (!online) return;
    listPriceStores(supabase)
      .then((list) => {
        setStores(list);
        write(STORES_KEY, list);
      })
      .catch(() => undefined);
  }, [online]);

  // The chosen store's products: from the phone first, refreshed when online.
  useEffect(() => {
    write(LAST_STORE_KEY, storeId);
    if (!storeId) {
      setCached(null);
      return;
    }
    setCached(read(productsKey(storeId), null));
    if (!online) return;
    setLoading(true);
    listPriceProducts(supabase, storeId)
      .then((items) => {
        const next = { at: new Date().toISOString(), items };
        setCached(next);
        write(productsKey(storeId), next);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [storeId, online]);

  const send = useCallback(async () => {
    if (queue.length === 0 || sending) return;
    setSending(true);
    setMessage(null);
    try {
      const batch = queue.slice(0, 500);
      await submitPriceChanges(
        supabase,
        batch.map(({ client_ref, product_id, new_price, new_compare_at_price, note, noted_at }) => ({
          client_ref,
          product_id,
          new_price,
          new_compare_at_price,
          note: note ?? null,
          noted_at,
        })),
      );
      const sentRefs = new Set(batch.map((q) => q.client_ref));
      saveQueue(read<QueuedPrice[]>(QUEUE_KEY, []).filter((q) => !sentRefs.has(q.client_ref)));
      setMessage({ kind: "ok", text: `${batch.length} price${batch.length === 1 ? "" : "s"} sent for approval.` });
    } catch (err) {
      setMessage({
        kind: "error",
        text: navigator.onLine
          ? `Couldn't send: ${err instanceof Error ? err.message : "please try again"}`
          : "No internet. The prices are safe on this phone and will be sent when you're online.",
      });
    } finally {
      setSending(false);
    }
  }, [queue, sending, saveQueue]);

  // Back online with prices waiting: send them.
  useEffect(() => {
    if (online && queue.length > 0) void send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const queuedById = useMemo(() => new Map(queue.map((q) => [q.product_id, q])), [queue]);
  const storeName = stores.find((s) => s.id === storeId)?.store_name ?? "";

  function note(product: PriceProduct, price: string, compare: string) {
    const newPrice = Number(price);
    const newCompare = compare.trim() === "" ? null : Number(compare);
    const rest = queue.filter((q) => q.product_id !== product.id);
    const unchanged =
      !(newPrice > 0) ||
      (newPrice === Number(product.price) && (newCompare ?? null) === (product.compare_at_price ?? null));
    if (unchanged || (newCompare !== null && !(newCompare > 0))) {
      saveQueue(rest);
      return;
    }
    saveQueue([
      ...rest,
      {
        client_ref: queuedById.get(product.id)?.client_ref ?? crypto.randomUUID(),
        product_id: product.id,
        new_price: newPrice,
        new_compare_at_price: newCompare,
        noted_at: new Date().toISOString(),
        name: product.name,
        store: storeName,
        old_price: Number(product.price),
      },
    ]);
  }

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = cached?.items ?? [];
    return q ? all.filter((p) => `${p.name} ${p.sku ?? ""} ${p.category ?? ""}`.toLowerCase().includes(q)) : all;
  }, [cached, search]);

  return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-3 pb-28">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[18px] font-bold text-ink-dark">Price updates</p>
          <p className="text-xs text-muted">Write the new price next to each product. Prices go live after an admin approves them.</p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-[11.5px] font-bold ${online ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}
        >
          {online ? "● Online" : "● Offline: saving on this phone"}
        </span>
      </div>

      <select
        value={storeId}
        onChange={(e) => setStoreId(e.target.value)}
        className="rounded-lg border border-border bg-white px-3 py-3 text-[15px] text-ink-dark"
      >
        <option value="">Choose a store…</option>
        {stores.map((s) => (
          <option key={s.id} value={s.id}>
            {s.store_name} ({s.products})
          </option>
        ))}
      </select>
      {stores.length === 0 && !online ? (
        <p className="text-[13px] text-danger">Open this page once with internet so the store list is saved on the phone.</p>
      ) : null}

      {storeId ? (
        <>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product, SKU or category"
            className="rounded-lg border border-border bg-white px-3 py-3 text-[15px] text-ink-dark outline-none focus:border-primary-light"
          />
          <p className="text-[12px] text-muted">
            {loading
              ? "Loading latest prices…"
              : cached
                ? `${cached.items.length} products · saved on phone ${new Date(cached.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`
                : online
                  ? ""
                  : "This store isn't saved on the phone yet. Open it once with internet."}
          </p>

          <div className="flex flex-col gap-2">
            {items.map((p) => (
              <PriceRow key={p.id} product={p} queued={queuedById.get(p.id)} onNote={note} />
            ))}
          </div>
        </>
      ) : null}

      {/* send bar, always reachable with the thumb */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-[760px] items-center justify-between gap-3">
          <div className="min-w-0 text-[13px]">
            {message ? (
              <p className={message.kind === "ok" ? "text-success" : "text-danger"}>{message.text}</p>
            ) : (
              <p className="text-muted">
                {queue.length === 0 ? "No prices waiting." : `${queue.length} price${queue.length === 1 ? "" : "s"} saved on this phone, not sent yet.`}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={queue.length === 0 || sending || !online}
            onClick={() => void send()}
            className="shrink-0 rounded-lg bg-accent px-4 py-3 text-[14px] font-bold text-white disabled:opacity-50"
          >
            {sending ? "Sending…" : `Send ${queue.length || ""} for approval`}
          </button>
        </div>
      </div>
    </div>
  );
}

function PriceRow({
  product: p,
  queued,
  onNote,
}: {
  product: PriceProduct;
  queued: QueuedPrice | undefined;
  onNote: (p: PriceProduct, price: string, compare: string) => void;
}) {
  const [price, setPrice] = useState(queued ? String(queued.new_price) : "");
  const [compare, setCompare] = useState(queued?.new_compare_at_price ? String(queued.new_compare_at_price) : "");
  const [showCompare, setShowCompare] = useState(!!queued?.new_compare_at_price);

  // the row was sent (queue cleared): empty the boxes again
  useEffect(() => {
    if (!queued) {
      setPrice("");
      setCompare("");
    }
  }, [queued]);

  // An empty box means "no change": a new price alone keeps the current "was" price.
  const commit = () =>
    onNote(
      p,
      price.trim() || String(p.price),
      compare.trim() || (p.compare_at_price ? String(p.compare_at_price) : ""),
    );
  const changePct = queued ? Math.round(((queued.new_price - Number(p.price)) / Number(p.price)) * 100) : 0;

  return (
    <div className={`flex gap-3 rounded-xl border p-3 ${queued ? "border-accent bg-accent/5" : "border-border bg-white"}`}>
      {p.image_url ? (
        // eslint-disable-next-line jsx-a11y/alt-text
        <img src={cdnImage(p.image_url, 120)} className="h-14 w-14 shrink-0 rounded-lg object-cover" loading="lazy" />
      ) : (
        <div className="h-14 w-14 shrink-0 rounded-lg bg-surface-alt" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-ink-dark">{p.name}</p>
        <p className="text-[11.5px] text-muted">
          {[p.sku, p.category, p.status === "published" ? null : p.status].filter(Boolean).join(" · ")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-muted">
            Now <b className="text-ink-dark">{money(p.price)}</b>
            {p.compare_at_price ? <span className="ml-1 line-through">{money(p.compare_at_price)}</span> : null}
          </span>
          <input
            type="number"
            inputMode="decimal"
            min={1}
            value={price}
            placeholder="New price"
            onChange={(e) => setPrice(e.target.value)}
            onBlur={() => commit()}
            className="w-[120px] rounded-lg border border-border px-2.5 py-2 text-[15px] font-semibold text-ink-dark outline-none focus:border-accent"
          />
          {showCompare ? (
            <input
              type="number"
              inputMode="decimal"
              min={1}
              value={compare}
              placeholder="Was price"
              onChange={(e) => setCompare(e.target.value)}
              onBlur={() => commit()}
              className="w-[110px] rounded-lg border border-border px-2.5 py-2 text-[14px] text-ink-dark outline-none focus:border-accent"
            />
          ) : (
            <button type="button" onClick={() => setShowCompare(true)} className="text-[12px] font-semibold text-primary">
              + discount
            </button>
          )}
        </div>
        {queued ? (
          <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold text-accent">
            Saved: {money(queued.new_price)} {changePct ? `(${changePct > 0 ? "+" : ""}${changePct}%)` : ""}
            <button
              type="button"
              className="text-muted underline"
              onClick={() => {
                setPrice("");
                setCompare("");
                onNote(p, String(p.price), p.compare_at_price ? String(p.compare_at_price) : "");
              }}
            >
              undo
            </button>
          </p>
        ) : null}
      </div>
    </div>
  );
}
