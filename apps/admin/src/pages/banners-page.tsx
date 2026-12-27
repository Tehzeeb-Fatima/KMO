import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBanner,
  getPlatformSettings,
  updatePlatformSettings,
  deleteBanner,
  listAllBanners,
  listProductsBySlugs,
  logAdminAction,
  updateBanner,
  type BannerRow,
  uploadPromotionImage,
} from "@kmo/shared/api";
import { cdnImage, colourCards, mainImageUrl, parseProductLink } from "@kmo/shared/lib";
import { ConfirmDialog } from "@kmo/shared/ui";
import { useAuth } from "@kmo/shared/auth";
import { supabase } from "../lib/supabase";

const isVideo = (url: string) => /\.(mp4|webm)(\?|$)/i.test(url);

function MediaPreview({ url, className }: { url: string; className: string }) {
  return isVideo(url) ? (
    <video src={url} muted loop autoPlay playsInline className={`object-cover ${className}`} />
  ) : (
    <div className={`bg-cover bg-center ${className}`} style={{ backgroundImage: `url(${url})` }} />
  );
}

function MediaUpload({
  label,
  url,
  onChange,
  onRemove,
  onBusy,
  onError,
}: {
  label: string;
  url: string | null;
  onChange: (url: string) => void;
  /** Optional files only: takes the file off the banner. */
  onRemove?: () => void;
  onBusy: (busy: boolean) => void;
  onError: (message: string | null) => void;
}) {
  const [uploading, setUploading] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[12.5px] font-bold text-ink-dark">{label}</span>
      {url ? <MediaPreview url={url} className="h-[90px] w-[240px] rounded-[9px] border border-border" /> : null}
      <label className="w-fit cursor-pointer rounded-lg border border-border bg-white px-4 py-2.5 text-[12.5px] font-bold text-primary">
        {uploading ? "Uploading…" : url ? "Change file" : "Upload image or video"}
        <input
          type="file"
          accept="image/*,video/mp4,video/webm"
          className="hidden"
          disabled={uploading}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setUploading(true);
            onBusy(true);
            try {
              onChange(await uploadPromotionImage(supabase, file));
              onError(null);
            } catch (err) {
              onError(err instanceof Error ? err.message : "Upload failed.");
            } finally {
              setUploading(false);
              onBusy(false);
            }
          }}
        />
      </label>
      {url && onRemove ? (
        <button type="button" onClick={onRemove} disabled={uploading} className="w-fit text-[12px] font-bold text-danger">
          Remove file
        </button>
      ) : null}
    </div>
  );
}

/** Hand-picked products for the homepage "Don't Miss This" block. */
export function DealProducts() {
  const queryClient = useQueryClient();
  const { data: settings } = useQuery({ queryKey: ["platform-settings"], queryFn: () => getPlatformSettings(supabase) });
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? (settings?.home_deal_links ?? []).join("\n");
  const save = useMutation({
    mutationFn: () =>
      updatePlatformSettings(supabase, { home_deal_links: value.split(/\s+/).filter((l) => l.includes("/product/")) }),
    onSuccess: () => {
      setDraft(null);
      queryClient.invalidateQueries({ queryKey: ["platform-settings"] });
    },
  });
  return (
    <div className="flex max-w-[640px] flex-col gap-3 rounded-xl border border-border bg-surface p-[22px_24px]">
      <p className="text-[15px] font-bold text-ink">Don&apos;t Miss This products</p>
      <p className="text-xs text-muted">
        Paste up to 6 product links, one per line, in the order to show. A link copied with a colour shows that colour.
        Leave empty for an automatic mix that changes every Monday.
      </p>
      <textarea
        rows={7}
        value={value}
        disabled={!settings}
        onChange={(e) => setDraft(e.target.value)}
        className="rounded-lg border border-border px-3 py-2.5 text-[12.5px] outline-none focus:border-primary-light"
      />
      {save.isError ? <p className="text-[12.5px] font-semibold text-danger">{(save.error as Error).message}</p> : null}
      <button
        type="button"
        disabled={draft === null || save.isPending}
        onClick={() => save.mutate()}
        className="w-fit rounded-[7px] bg-accent px-5 py-2.5 text-[13px] font-bold text-white disabled:opacity-60"
      >
        {save.isPending ? "Saving…" : save.isSuccess && draft === null ? "Saved" : "Save products"}
      </button>
    </div>
  );
}

/** Hand-picked products for the swipe slider on the mobile app's home page. */
export function AppSlider() {
  const queryClient = useQueryClient();
  const { data: settings } = useQuery({ queryKey: ["platform-settings"], queryFn: () => getPlatformSettings(supabase) });
  const links = settings?.app_slider_links ?? [];
  const slugs = [...new Set(links.flatMap((l) => parseProductLink(l)?.slug ?? []))];
  const { data: products } = useQuery({
    queryKey: ["app-slider-products", slugs.join(",")],
    queryFn: () => listProductsBySlugs(supabase, slugs),
    enabled: slugs.length > 0,
    placeholderData: (old) => old,
  });
  const [link, setLink] = useState("");
  const save = useMutation({
    mutationFn: (next: string[]) => updatePlatformSettings(supabase, { app_slider_links: next }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["platform-settings"] }),
  });
  const add = useMutation({
    mutationFn: async () => {
      const found = parseProductLink(link);
      if (!found) throw new Error("Paste the link of a product page.");
      if (links.some((l) => parseProductLink(l)?.slug === found.slug)) throw new Error("This product is already in the slider.");
      const [product] = await listProductsBySlugs(supabase, [found.slug]);
      if (!product) throw new Error("No live product has this link.");
      await save.mutateAsync([...links, link.trim()]);
    },
    onSuccess: () => setLink(""),
  });
  const move = (i: number, by: 1 | -1) => {
    const next = [...links];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    save.mutate(next);
  };
  const busy = save.isPending || add.isPending;
  const error = (add.error ?? save.error) as Error | null;
  const small = "rounded-md border border-border bg-white px-2.5 py-1.5 text-[12px] font-bold disabled:opacity-40";

  return (
    <div className="flex max-w-[640px] flex-col gap-3 rounded-xl border border-border bg-surface p-[22px_24px]">
      <p className="text-[15px] font-bold text-ink">Mobile app slider</p>
      <p className="text-xs text-muted">
        Big product cards on the app&apos;s home page that shoppers swipe through. Add as many as you want. A link copied
        with a colour opens on that colour. With no products here, the slider is hidden.
      </p>
      {settings && !("app_slider_links" in settings) ? (
        <p className="text-[12.5px] font-semibold text-danger">The database needs one small update before this can be used.</p>
      ) : null}
      {links.length ? (
        <ul className="flex flex-col">
          {links.map((l, i) => {
            const parsed = parseProductLink(l);
            const p = products?.find((x) => x.slug === parsed?.slug);
            const colours = p ? colourCards(p.product_variants, p.product_images) : [];
            const image = p ? (colours.find((c) => c.colour === parsed?.colour)?.imageUrl ?? mainImageUrl(p.product_images)) : undefined;
            const name = p?.name ?? parsed?.slug ?? l;
            return (
              <li key={l} className="flex items-center gap-3 border-t border-[#F5F0EE] py-2.5 text-[13px]">
                <span
                  className="h-12 w-12 shrink-0 rounded-md bg-surface-alt bg-cover bg-center"
                  style={image ? { backgroundImage: `url(${cdnImage(image, 160)})` } : undefined}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-ink-dark">{name}</span>
                  <span className={`block text-[12px] ${products && !p ? "font-semibold text-danger" : "text-muted"}`}>
                    {products && !p ? "No longer live, so the app skips it" : colours.length ? `${colours.length} colours to tap` : p ? "One photo" : "Loading…"}
                  </span>
                </span>
                <button type="button" aria-label={`Move ${name} up`} disabled={busy || i === 0} onClick={() => move(i, -1)} className={`${small} text-ink-dark`}>↑</button>
                <button type="button" aria-label={`Move ${name} down`} disabled={busy || i === links.length - 1} onClick={() => move(i, 1)} className={`${small} text-ink-dark`}>↓</button>
                <button type="button" aria-label={`Remove ${name}`} disabled={busy} onClick={() => save.mutate(links.filter((_, k) => k !== i))} className={`${small} text-danger`}>Remove</button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <input
          aria-label="Product link for the app slider"
          placeholder="https://karachimartonline.com/product/…"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          className="min-w-[240px] flex-1 rounded-lg border border-border px-3 py-2.5 text-[12.5px] outline-none focus:border-primary-light"
        />
        <button type="submit" disabled={!settings || !("app_slider_links" in settings) || !link.trim() || busy} className="rounded-[7px] bg-accent px-5 py-2.5 text-[13px] font-bold text-white disabled:opacity-60">
          {busy ? "Saving…" : "Add product"}
        </button>
      </form>
      {error ? <p className="text-[12.5px] font-semibold text-danger">{error.message}</p> : null}
    </div>
  );
}

/** bannersOnly: inside Settings, where the product lists have their own sections. */
export function BannersPage({ bannersOnly = false }: { bannersOnly?: boolean }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { data: banners, isLoading } = useQuery({
    queryKey: ["admin-banners"],
    queryFn: () => listAllBanners(supabase),
  });

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageUrlUr, setImageUrlUr] = useState<string | null>(null);
  const [mobileUrl, setMobileUrl] = useState<string | null>(null);
  const [mobileUrlUr, setMobileUrlUr] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [sortOrder, setSortOrder] = useState("0");
  const [placement, setPlacement] = useState("hero");
  const [error, setError] = useState<string | null>(null);
  /** The banner being edited in the form; null while adding a new one. */
  const [editing, setEditing] = useState<BannerRow | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  function fillForm(b: BannerRow | null) {
    setEditing(b);
    setImageUrl(b?.image_url ?? null);
    setImageUrlUr(b?.image_url_ur ?? null);
    setMobileUrl(b?.image_url_mobile ?? null);
    setMobileUrlUr(b?.image_url_mobile_ur ?? null);
    setTitle(b?.title ?? "");
    setLinkUrl(b?.link_url ?? "");
    setSortOrder(String(b?.sort_order ?? 0));
    setPlacement(b?.placement ?? "hero");
    setError(null);
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!imageUrl) throw new Error("Upload a banner image or video first.");
      const values = {
        image_url: imageUrl,
        image_url_ur: imageUrlUr,
        image_url_mobile: mobileUrl,
        image_url_mobile_ur: mobileUrlUr,
        title: title.trim() || null,
        link_url: linkUrl.trim() || null,
        sort_order: Number(sortOrder) || 0,
        placement,
      };
      if (!editing) return createBanner(supabase, { ...values, is_active: true });
      return updateBanner(supabase, editing.id, {
        ...values,
        // a button spot belongs to its picture: with a new picture the whole banner is the link
        ...(imageUrl !== editing.image_url ? { link_area: null } : {}),
        ...(imageUrlUr !== editing.image_url_ur ? { link_area_ur: null } : {}),
        ...(mobileUrl !== editing.image_url_mobile ? { link_area_mobile: null } : {}),
        ...(mobileUrlUr !== editing.image_url_mobile_ur ? { link_area_mobile_ur: null } : {}),
      });
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["admin-banners"] });
      if (user) void logAdminAction(supabase, user.id, editing ? "banner.update" : "banner.create", "banner", saved.id);
      fillForm(null);
    },
    onError: (err: Error) => setError(err.message),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      updateBanner(supabase, id, { is_active }),
    onSuccess: (_v, { id }) => {
      queryClient.invalidateQueries({ queryKey: ["admin-banners"] });
      if (user) void logAdminAction(supabase, user.id, "banner.toggle", "banner", id);
    },
  });

  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string | null } | null>(
    null,
  );
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteBanner(supabase, id),
    onSuccess: (_v, id) => {
      if (editing?.id === id) fillForm(null);
      queryClient.invalidateQueries({ queryKey: ["admin-banners"] });
      if (user) void logAdminAction(supabase, user.id, "banner.delete", "banner", id);
      setPendingDelete(null);
    },
  });

  return (
    <div className="flex flex-col gap-5">
      <div ref={formRef} className="flex max-w-[640px] scroll-mt-24 flex-col gap-3.5 rounded-xl border border-border bg-surface p-[22px_24px]">
        <p className="text-[15px] font-bold text-ink">{editing ? `Edit banner: ${editing.title || "Untitled banner"}` : "Add homepage banner"}</p>
        <p className="text-xs text-muted">
          Banners appear as a slider at the top of the homepage, in the order below. Use an image
          or MP4 video of exactly 1600 × 600 px (8:3) so nothing gets cut off. Videos play muted
          on a loop. The Urdu file is optional; without it the Urdu site shows the English one. Phone versions are optional: 1080 × 1350 px (4:5), shown on phones instead of the wide file.
        </p>
        <p className="text-xs text-muted">
          <b>Don&apos;t Miss This</b> is the side banner beside the weekly products on the homepage. Images only:
          800 × 1040 px for desktop and 1080 × 720 px for the phone version. Its link is used by the Shop now
          button. Only the first active one (lowest order) shows.
        </p>

        <div className="flex flex-wrap gap-2">
          {([
            ["hero", "Top slider"],
            ["deal", "Don't Miss This"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setPlacement(value)}
              className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-bold ${
                placement === value ? "bg-primary text-white" : "border border-border bg-white text-ink-dark"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-start gap-4">
          <MediaUpload label="English" url={imageUrl} onChange={setImageUrl} onBusy={setUploading} onError={setError} />
          <MediaUpload label="Urdu (optional)" url={imageUrlUr} onChange={setImageUrlUr} onRemove={() => setImageUrlUr(null)} onBusy={setUploading} onError={setError} />
          <MediaUpload label="Phone, English (optional)" url={mobileUrl} onChange={setMobileUrl} onRemove={() => setMobileUrl(null)} onBusy={setUploading} onError={setError} />
          <MediaUpload label="Phone, Urdu (optional)" url={mobileUrlUr} onChange={setMobileUrlUr} onRemove={() => setMobileUrlUr(null)} onBusy={setUploading} onError={setError} />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-bold text-ink-dark">Title (optional)</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Eid Sale"
              className="rounded-lg border border-border px-3 py-2.5 text-[13px] outline-none focus:border-primary-light"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-bold text-ink-dark">Link (optional)</span>
            <input
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="/search?promo=… or https://…"
              className="rounded-lg border border-border px-3 py-2.5 text-[13px] outline-none focus:border-primary-light"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-bold text-ink-dark">Order</span>
            <input
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="rounded-lg border border-border px-3 py-2.5 text-[13px] outline-none focus:border-primary-light"
            />
          </label>
        </div>

        {error ? <p className="text-[12.5px] font-semibold text-danger">{error}</p> : null}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || uploading}
            className="rounded-[7px] bg-accent px-5 py-2.5 text-[13px] font-bold text-white disabled:opacity-60"
          >
            {saveMutation.isPending ? "Saving…" : editing ? "Save changes" : "Add banner"}
          </button>
          {editing ? (
            <button
              type="button"
              onClick={() => fillForm(null)}
              disabled={saveMutation.isPending}
              className="rounded-[7px] border border-border bg-white px-5 py-2.5 text-[13px] font-bold text-ink-dark disabled:opacity-60"
            >
              Cancel
            </button>
          ) : null}
        </div>
      </div>

      {bannersOnly ? null : (
        <>
          <DealProducts />
          <AppSlider />
        </>
      )}

      <div className="flex max-w-[860px] flex-col gap-3">
        <p className="text-[15px] font-bold text-ink">Banners</p>
        {isLoading ? <p className="text-sm text-muted">Loading…</p> : null}
        {!isLoading && (banners?.length ?? 0) === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">
            No banners yet.
          </div>
        ) : null}
        {banners?.map((b) => (
          <div
            key={b.id}
            className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-surface p-4"
          >
            <MediaPreview url={b.image_url} className="h-[70px] w-[180px] shrink-0 rounded-[8px]" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-[13.5px] font-bold text-ink-dark">
                {b.title || "Untitled banner"}
              </span>
              <span className="truncate text-[11.5px] text-muted-table">
                {b.placement === "deal" ? "Don't Miss This" : b.placement === "middle" ? "Middle of page (not shown now)" : "Top slider"} · {b.is_active ? "On" : "Off"} · {isVideo(b.image_url) ? "Video" : "Image"}
                {b.image_url_ur ? " · Urdu version" : ""}
                {b.image_url_mobile || b.image_url_mobile_ur ? " · Phone version" : ""} · Order {b.sort_order}
                {b.link_url ? ` · ${b.link_url}` : ""}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saveMutation.isPending || uploading}
                onClick={() => {
                  fillForm(b);
                  formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className="rounded-md border border-border bg-white px-2.5 py-1.5 text-[11px] font-bold text-primary disabled:opacity-60"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => toggleMutation.mutate({ id: b.id, is_active: !b.is_active })}
                className="rounded-md border border-border bg-white px-2.5 py-1.5 text-[11px] font-bold text-primary"
              >
                {b.is_active ? "Turn off" : "Turn on"}
              </button>
              <button
                type="button"
                onClick={() => setPendingDelete({ id: b.id, title: b.title })}
                className="rounded-md border border-border bg-white px-2.5 py-1.5 text-[11px] font-bold text-danger"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={!!pendingDelete}
        title={`Delete "${pendingDelete?.title || "this banner"}"?`}
        message="It will be removed from the homepage slider."
        confirmLabel="Delete"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate(pendingDelete!.id)}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
