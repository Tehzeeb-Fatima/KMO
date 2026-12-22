import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@kmo/shared/auth";
import { isStoreSlug, removeStoreItem, setMyShipAsDefault, STORE_BASE_URL, storeSlugFrom, updateMyStore } from "@kmo/shared/api";
import { supabase } from "../lib/supabase";
import { rs } from "../lib/format";
import { useMe, useStoreItems } from "../lib/ds";

const card = "flex flex-col gap-3 rounded-xl border border-border bg-surface p-5";
const field = "rounded-lg border border-border bg-surface px-3 py-2 text-[14px]";

/** The dropshipper's own store page: name, link, open/closed, products, and the name on parcels. */
export function StorePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const me = useMe();
  const items = useStoreItems();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [on, setOn] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!me.data) return;
    setName(me.data.store_name ?? me.data.business_name ?? "");
    setSlug(me.data.store_slug ?? storeSlugFrom(me.data.business_name ?? me.data.full_name ?? ""));
    setOn(me.data.store_slug ? !!me.data.store_on : true);
  }, [me.data]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["my-dropshipper"] });
  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Write your store name.");
      if (!isStoreSlug(slug)) throw new Error("The link can use small letters, numbers and dashes (3 to 40).");
      await updateMyStore(supabase, user!.id, { store_slug: slug, store_name: name.trim(), store_on: on });
    },
    onSuccess: () => {
      setMsg("Saved ✓");
      void refresh();
    },
    onError: (e) => setMsg((e as Error).message),
  });
  const shipAs = useMutation({
    mutationFn: (v: "kmo" | "store") => setMyShipAsDefault(supabase, user!.id, v),
    onSuccess: () => void refresh(),
  });
  const remove = useMutation({
    mutationFn: (pid: string) => removeStoreItem(supabase, user!.id, pid),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["dropship-store-items"] }),
  });

  if (me.isLoading) return <p className="text-sm text-muted">Loading…</p>;
  const saved = me.data?.store_slug;
  const link = saved ? `${STORE_BASE_URL}${saved}` : null;
  const invite = link ? `Shop from my store. Cash on delivery: ${link}` : "";
  const def = (me.data as { ship_as_default?: string } | null)?.ship_as_default ?? "kmo";

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={card}>
        <p className="text-[15px] font-bold text-ink-dark">Your store page</p>
        <p className="text-[13px] text-muted">
          Your own page with your prices. Only people you send the link to can see it. It shows no KMO prices.
        </p>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-dark">
          Store name
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sana Collection" />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-dark">
          Link
          <div className="flex items-center gap-1 text-[13px] font-normal text-muted">
            {STORE_BASE_URL}
            <input className={`${field} flex-1`} value={slug} onChange={(e) => setSlug(storeSlugFrom(e.target.value))} />
          </div>
        </label>
        <label className="flex items-center gap-2 text-[13px] text-ink">
          <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
          Store is open
        </label>
        <div className="flex items-center gap-3">
          <button type="button" disabled={save.isPending} onClick={() => save.mutate()} className="rounded-lg bg-primary px-4 py-2 text-[13px] font-bold text-white disabled:opacity-60">
            {save.isPending ? "Saving…" : "Save"}
          </button>
          {msg ? <span className="text-[13px] text-muted">{msg}</span> : null}
        </div>
        {link ? (
          <div className="flex flex-col gap-2 rounded-lg bg-surface-alt p-3">
            <a href={link} target="_blank" rel="noreferrer" className="break-all text-[13px] font-semibold text-primary">
              {link}
            </a>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}
                className="rounded-lg border border-border px-3 py-1.5 text-[12.5px] font-semibold text-ink"
              >
                {copied ? "Copied ✓" : "Copy link"}
              </button>
              <a href={`https://wa.me/?text=${encodeURIComponent(invite)}`} target="_blank" rel="noreferrer" className="rounded-lg bg-[#25D366] px-3 py-1.5 text-[12.5px] font-bold text-white">
                Send on WhatsApp
              </a>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-4">
        <div className={card}>
          <p className="text-[15px] font-bold text-ink-dark">Name on your parcels</p>
          <p className="text-[13px] text-muted">Your usual choice. You can change it on each order.</p>
          {(["kmo", "store"] as const).map((v) => (
            <label key={v} className="flex items-start gap-2 text-[13px] text-ink">
              <input type="radio" name="shipas" checked={def === v} disabled={v === "store" && !me.data?.store_name} onChange={() => shipAs.mutate(v)} />
              <span>
                <b>{v === "kmo" ? "Karachi Mart Online" : me.data?.store_name || "Your store name"}</b>
                <br />
                <span className="text-muted">
                  {v === "kmo" ? "Sent as KMO" : me.data?.store_name ? "Your customer sees your name, not KMO" : "Add your store name first"}
                </span>
              </span>
            </label>
          ))}
        </div>

        <div className={card}>
          <p className="text-[15px] font-bold text-ink-dark">Products in your store ({items.data?.length ?? 0})</p>
          {!items.data?.length ? (
            <p className="text-[13px] text-muted">
              None yet. Open a product in <Link to="/" className="font-semibold text-primary">Products</Link> and press "Add to my store".
            </p>
          ) : (
            items.data.map((x) => (
              <div key={x.product_id} className="flex items-center justify-between gap-2 border-t border-border pt-2 text-[13px]">
                <Link to={`/product/${x.product_id}`} className="min-w-0 flex-1 truncate text-ink hover:text-primary">
                  {x.products?.name ?? "Product"}
                </Link>
                <b>{rs(x.sell_price)}</b>
                <button type="button" onClick={() => remove.mutate(x.product_id)} className="text-danger">
                  Remove
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
