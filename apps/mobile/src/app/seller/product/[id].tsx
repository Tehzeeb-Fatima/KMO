import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import {
  addProductImage, bulkArchiveProducts, createProduct, createProductVariant, deleteProductPermanently, dropshipError, EMPTY_DROPSHIP, getProductDropship, getProductPurchasePrice,
  listVendorCategories, type listMyProducts, removeProductImage, removeProductVariant, removeProductVideo, setProductDropship, setProductPurchasePrice, updateProduct, updateProductVariant, uploadProductImage, uploadProductVideo,
} from "@kmo/shared/api";
import { categoryMatchesSearch, suggestCategories } from "@kmo/shared/lib/category-suggest";
import { categoryPath } from "@kmo/shared/lib/category-tree";
import { isColourOption, OPTION_SEPARATOR, splitSizes, variantLabel, variantOptions } from "@kmo/shared/lib/variant-options";
import type { ProductStatus } from "@kmo/shared/types";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { pickPhotos, pickVideo, takePhoto, type Picked } from "@/lib/media";
import { useAllCategories, useVendor } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { Icon } from "@/ui/icon";
import { Box, Btn, Failed, Field, Link, Loading, Note, Page, Photo, Pill, T } from "@/ui/kit";
import { Sheet, useToast } from "@/ui/overlay";
import { Option, Toggle } from "@/ui/partner";

interface Img { key: string; url: string; id?: string; file?: File; colour?: string | null }
interface Opt { key: string; id?: string; name: string; value: string; qty: string; was?: string }
type Audience = "web" | "both" | "ds";

const numeric = (x: string) => x.replace(/[^0-9.]/g, "");
/** An empty box means the stock is not counted. */
const toStock = (x: string) => (x.trim() === "" ? null : Math.max(0, Math.floor(Number(x) || 0)));
const fromStock = (n: number | null) => (n === null ? "" : String(n));

async function load(id: string) {
  const [row, buy, ds] = await Promise.all([
    supabase.from("products").select("*, product_images(*), product_variants(*)").eq("id", id).single(),
    getProductPurchasePrice(supabase, id),
    getProductDropship(supabase, id),
  ]);
  if (row.error) throw row.error;
  return { p: row.data as unknown as Awaited<ReturnType<typeof listMyProducts>>[number], buy, ds };
}
type Loaded = Awaited<ReturnType<typeof load>>;

export default function ProductPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLang();
  const isNew = id === "new";
  const q = useQuery({ queryKey: ["edit-product", id], queryFn: () => load(id), enabled: !isNew, staleTime: 0, gcTime: 0 });
  if (!isNew && !q.data) return <Page title={t("Edit product")}>{q.isError ? <Failed onRetry={() => void q.refetch()} /> : <Loading />}</Page>;
  return <Form key={id} from={q.data ?? null} />;
}

function Form({ from }: { from: Loaded | null }) {
  const { t } = useLang();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: vendor } = useVendor();
  const cats = useAllCategories().data ?? [];
  const p = from?.p;

  const [name, setName] = useState(p?.name ?? "");
  const [price, setPrice] = useState(p ? String(p.price) : "");
  const [before, setBefore] = useState(p?.compare_at_price ? String(p.compare_at_price) : "");
  const [stock, setStock] = useState(p ? fromStock(p.stock_quantity) : "");
  const [cat, setCat] = useState(p?.category_id ?? "");
  const [about, setAbout] = useState(p?.description ?? "");
  const [aboutUr, setAboutUr] = useState(p?.description_ur ?? "");
  const [shown, setShown] = useState(p ? p.status === "published" || p.status === "pending" : true);
  const [who, setWho] = useState<Audience>(from?.ds.enabled ? ((p as { website_hidden?: boolean }).website_hidden ? "ds" : "both") : "web");
  const [dsPrice, setDsPrice] = useState(from?.ds.dropshipPrice ? String(from.ds.dropshipPrice) : "");
  const [buy, setBuy] = useState(from?.buy != null ? String(from.buy) : "");
  const [brand, setBrand] = useState(p?.brand ?? "");
  const [tags, setTags] = useState((p?.tags ?? []).join(", "));
  const [weight, setWeight] = useState(p?.weight_grams ? String(p.weight_grams) : "");
  const [low, setLow] = useState(String(p?.low_stock_threshold ?? 15));
  const [seo, setSeo] = useState({ title: p?.seo_title ?? "", text: p?.seo_description ?? "" });
  const [video, setVideo] = useState<{ url?: string; picked?: Picked } | null>(p?.video_url ? { url: p.video_url } : null);
  const [opts, setOpts] = useState<Opt[]>(
    () => p?.product_variants.map((v) => ({ key: v.id, id: v.id, name: v.option_name, value: v.option_value, qty: fromStock(v.stock_quantity), was: fromStock(v.stock_quantity) })) ?? [],
  );
  const [imgs, setImgs] = useState<Img[]>(
    () =>
      p?.product_images
        .slice()
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((i) => {
          const v = p.product_variants.find((x) => x.id === i.variant_id);
          return { key: i.id, id: i.id, url: i.url, colour: v ? (Object.entries(variantOptions(v)).find(([n]) => isColourOption(n))?.[1] ?? null) : null };
        }) ?? [],
  );
  const [sheet, setSheet] = useState<"photo" | "cat" | "opt" | "delete" | null>(null);
  const [img, setImg] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // What has reached the server so far. If the internet drops half way, saving
  // again carries on from there and never makes the product twice.
  const done = useRef({ id: p?.id, imgs: new Set(p?.product_images.map((x) => x.id)), opts: new Set(p?.product_variants.map((x) => x.id)), oldVideo: p?.video_url ?? null, status: p?.status });

  const colours = [...new Set(opts.flatMap((o) => Object.entries(variantOptions({ option_name: o.name, option_value: o.value })).filter(([n]) => isColourOption(n)).map(([, v]) => v)).filter(Boolean))];
  const total = opts.some((o) => toStock(o.qty) === null) ? null : opts.reduce((n, o) => n + (toStock(o.qty) ?? 0), 0);
  const ds = { enabled: who !== "web", dropshipPrice: dsPrice.trim() ? Number(dsPrice) : null };

  const add = async (get: () => Promise<Picked[] | null>) => {
    setSheet(null);
    try {
      const got = await get();
      if (!got) return toast(t("Allow the camera in your phone's settings first."));
      setImgs((x) => [...x, ...got.map((g) => ({ key: g.key, url: g.uri, file: g.file }))]);
    } catch {
      toast(t("Couldn't open the photo. Please try another one."));
    }
  };

  const check = (): string | null => {
    if (!imgs.length) return t("Add at least one photo.");
    if (!name.trim()) return t("Enter a product name.");
    if (!cat) return t("Choose a category.");
    if (!(Number(price) > 0)) return t("Enter the price.");
    if (before && Number(before) <= Number(price)) return t("The price before sale must be higher than the price, or leave it empty.");
    const e = dropshipError(ds, Number(price));
    if (e) return t(e);
    const none = colours.length > 1 ? colours.filter((c) => !imgs.some((i) => i.colour === c)) : [];
    if (none.length) return t("Tap a photo and choose its colour. No photo yet for: {c}", { c: none.join(", ") });
    return null;
  };

  const save = useMutation({
    mutationFn: async () => {
      const d = done.current;
      const qty = opts.length ? total : toStock(stock);
      const sameStock = !!p && qty === p.stock_quantity;
      const fields = {
        name: name.trim(),
        price: Number(price),
        compare_at_price: before ? Number(before) : null,
        category_id: cat,
        description: about,
        description_ur: aboutUr.trim() || null,
        // new products wait for KMO's check; a live one stays live
        status: (!shown ? "draft" : d.status === "published" ? "published" : "pending") as ProductStatus,
        ...({ website_hidden: who === "ds" } as object),
        brand: brand.trim() || null,
        tags: tags.split(",").map((x) => x.trim()).filter(Boolean),
        weight_grams: weight ? Number(weight) : null,
        low_stock_threshold: low.trim() === "" ? 15 : Number(low),
        seo_title: seo.title.trim() || null,
        seo_description: seo.text.trim() || null,
      };
      if (d.id) {
        // an untouched stock is not sent, so a sale made meanwhile isn't undone
        await updateProduct(supabase, d.id, sameStock ? fields : { ...fields, stock_quantity: qty });
      } else {
        const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "product"}-${Date.now().toString(36)}`;
        d.id = (await createProduct(supabase, { vendor_id: vendor!.id, slug, ...fields, stock_quantity: qty })).id;
      }
      const id = d.id;
      const cost = buy.trim() ? Number(buy) : null;
      if (cost !== (from?.buy ?? null)) await setProductPurchasePrice(supabase, id, cost);
      const was = from?.ds ?? EMPTY_DROPSHIP;
      if (was.enabled !== ds.enabled || was.dropshipPrice !== ds.dropshipPrice) await setProductDropship(supabase, id, ds);

      for (const x of [...d.imgs]) {
        if (imgs.some((i) => i.id === x)) continue;
        await removeProductImage(supabase, x);
        d.imgs.delete(x);
      }
      // new options first, so a customer's cart can move to one with the same name
      for (const o of opts) {
        if (!o.id) {
          o.id = (await createProductVariant(supabase, { product_id: id, option_name: o.name, option_value: o.value, stock_quantity: toStock(o.qty) })).id;
          d.opts.add(o.id);
        } else if (o.qty !== o.was) await updateProductVariant(supabase, o.id, { stock_quantity: toStock(o.qty) });
        o.was = o.qty;
      }
      for (const x of [...d.opts]) {
        if (opts.some((o) => o.id === x)) continue;
        await removeProductVariant(supabase, x);
        d.opts.delete(x);
      }
      const forColour = (c?: string | null) =>
        (c && opts.find((o) => Object.entries(variantOptions({ option_name: o.name, option_value: o.value })).some(([n, v]) => isColourOption(n) && v.toLowerCase() === c.toLowerCase()))?.id) || null;
      for (const [n, i] of imgs.entries()) {
        if (i.file) {
          const url = await uploadProductImage(supabase, id, i.file);
          i.id = (await addProductImage(supabase, id, url, n, forColour(i.colour))).id;
          i.file = undefined;
          d.imgs.add(i.id);
        } else if (i.id) {
          const { error } = await supabase.from("product_images").update({ sort_order: n, variant_id: forColour(i.colour) }).eq("id", i.id);
          if (error) throw error;
        }
      }
      if (video?.picked) {
        const url = await uploadProductVideo(supabase, id, video.picked.file);
        d.oldVideo = url;
        video.url = url;
        video.picked = undefined;
      } else if (!video && d.oldVideo) {
        await removeProductVideo(supabase, id, d.oldVideo);
        d.oldVideo = null;
      }
      return fields.status;
    },
    onSuccess: (status) => {
      toast(status === "pending" ? t("Saved. KMO will check it and make it live.") : t("Saved"));
      void qc.invalidateQueries({ queryKey: ["my-products"] });
      void qc.invalidateQueries({ queryKey: ["my-dropship-ids"] });
      router.back();
    },
    onError: (e) => {
      void qc.invalidateQueries({ queryKey: ["my-products"] });
      setProblem(`${t(friendlyError(e))} ${done.current.id ? t("Press Save again to finish.") : ""}`.trim());
    },
  });

  const gone = useMutation({
    mutationFn: () => (p!.status === "archived" ? deleteProductPermanently(supabase, p!.id) : bulkArchiveProducts(supabase, [p!.id])),
    onSuccess: () => {
      setSheet(null);
      toast(t("Product removed"));
      void qc.invalidateQueries({ queryKey: ["my-products"] });
      router.back();
    },
    onError: (e) => toast(t(friendlyError(e))),
  });

  const submit = () => {
    const bad = check();
    setProblem(bad);
    if (!bad) save.mutate();
  };
  const at = imgs.find((i) => i.key === img);
  const profit = Number(price) > 0 && Number(buy) > 0 ? Number(price) - Number(buy) : null;

  return (
    <Page
      title={p ? t("Edit product") : t("Add product")}
      footer={
        <View style={{ flex: 1, gap: 10 }}>
          {problem ? <Note kind="bad">{problem}</Note> : null}
          <Btn label={p ? t("Save") : t("Send to KMO")} icon="check" busy={save.isPending} disabled={!vendor} onPress={submit} />
        </View>
      }
    >
      <Box title={t("Photos")}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("Add photos")} onPress={() => setSheet("photo")} style={{ width: 116, height: 116, borderRadius: 22, backgroundColor: C.accTint, alignItems: "center", justifyContent: "center", gap: 6 }}>
            <Icon n="camera" s={28} c={C.acc} />
            <T w="b" z={13} c={C.acc}>{t("Add photos")}</T>
          </Pressable>
          {imgs.map((i, n) => (
            <Pressable key={i.key} accessibilityRole="button" accessibilityLabel={`${t("Photo {n}", { n: n + 1 })}${i.colour ? `, ${i.colour}` : ""}`} onPress={() => setImg(i.key)}>
              <Photo url={i.url} width={300} style={{ width: 116, height: 116, borderRadius: 22 }} />
              {n === 0 || i.colour ? (
                <View style={{ position: "absolute", left: 6, bottom: 6, right: 6, flexDirection: "row" }}>
                  <View style={{ backgroundColor: C.pri, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 2, maxWidth: "100%" }}><T w="b" z={11.5} c={C.white} numberOfLines={1}>{i.colour ?? t("Main")}</T></View>
                </View>
              ) : null}
            </Pressable>
          ))}
        </ScrollView>
        <T z={13} c={C.mut} style={{ marginTop: 10 }}>{imgs.length ? t("The first photo is the main one. Tap a photo to change it.") : t("Use a clear photo in good light, with only the product in it.")}</T>
      </Box>

      <Box style={{ gap: 14 }}>
        <Field label={t("Product name")} placeholder={t("e.g. Men's cotton T-shirt")} value={name} onChangeText={setName} />
        <View style={{ gap: 6 }}>
          <T w="s" z={14}>{t("Category")}</T>
          {!cat && name.trim().length > 2 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{suggestCategories(name, cats).map((c) => <Pill key={c.id} soft label={c.name} onPress={() => setCat(c.id)} />)}</View>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`${t("Category")}: ${categoryPath(cats, cat) || t("Choose a category")}`} onPress={() => setSheet("cat")} style={[S.between, { minHeight: 50, borderRadius: 16, backgroundColor: C.bg, paddingHorizontal: 14, gap: 8 }]}>
            <T w="m" z={16} c={cat ? C.ink : "#6e6478"} style={S.flex} numberOfLines={1}>{categoryPath(cats, cat) || t("Choose a category")}</T>
            <Icon n="down" s={18} c={C.mut} />
          </Pressable>
        </View>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={S.flex}><Field label={t("Price (Rs.)")} placeholder="1500" keyboardType="numeric" value={price} onChangeText={(x) => setPrice(numeric(x))} /></View>
          <View style={S.flex}><Field label={t("Before sale")} placeholder={t("Optional")} keyboardType="numeric" value={before} onChangeText={(x) => setBefore(numeric(x))} /></View>
        </View>
        {opts.length ? null : <Field label={t("How many in stock?")} placeholder={t("Leave empty if you don't count it")} keyboardType="number-pad" value={stock} onChangeText={(x) => setStock(x.replace(/\D/g, ""))} />}
        <Field label={t("About the product")} placeholder={t("Material, size, what is in the box")} multiline value={about} onChangeText={setAbout} />
      </Box>

      <Box title={t("Sizes and colours")} style={{ gap: 4 }}>
        {opts.length ? <T z={13} c={C.mut}>{t("Write how many you have of each. Empty means not counted.")}</T> : <T c={C.mut}>{t("Add these only if the customer has to choose.")}</T>}
        {opts.map((o) => (
          <View key={o.key} style={[S.row, { gap: 10, minHeight: 58 }]}>
            <T w="s" style={S.flex}>{variantLabel({ option_name: o.name, option_value: o.value })}</T>
            <View style={{ width: 78 }}>
              <Field accessibilityLabel={`${t("In stock")}, ${o.value}`} keyboardType="number-pad" value={o.qty} onChangeText={(x) => setOpts((l) => l.map((y) => (y.key === o.key ? { ...y, qty: x.replace(/\D/g, "") } : y)))} style={{ textAlign: "center", paddingHorizontal: 6 }} />
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`${t("Remove")} ${o.value}`} onPress={() => setOpts((l) => l.filter((y) => y.key !== o.key))} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Icon n="trash" s={19} c={C.bad} /></Pressable>
          </View>
        ))}
        <Btn kind="soft" icon="plus" label={t("Add sizes or colours")} onPress={() => setSheet("opt")} style={{ marginTop: 10 }} />
      </Box>

      <Box title={t("Who can sell it?")}>
        <Option first on={who === "web"} label={t("Only on the KMO website")} onPress={() => setWho("web")} />
        <Option on={who === "both"} label={t("Website and dropshippers")} text={t("Dropshippers find customers for it too")} onPress={() => setWho("both")} />
        <Option on={who === "ds"} label={t("Only dropshippers")} text={t("It does not show on the website")} onPress={() => setWho("ds")} />
        {who !== "web" ? (
          <View style={{ marginTop: 10 }}>
            <Field label={t("Price for dropshippers (Rs.)")} hint={t("Lower than your selling price, so they can earn.")} keyboardType="numeric" value={dsPrice} onChangeText={(x) => setDsPrice(numeric(x))} />
          </View>
        ) : null}
      </Box>

      <Box style={{ gap: 14 }}>
        <Toggle on={shown} set={setShown} label={t("Show this product")} text={shown ? (p?.status === "published" ? t("It is live now") : t("KMO checks it first, then it goes live")) : t("Saved, but nobody sees it")} />
        <Link label={more ? t("Hide more details") : t("More details")} onPress={() => setMore(!more)} />
        {more ? (
          <>
            <Field label={t("Your buying price (Rs.)")} hint={profit !== null ? t("Only you and KMO see this. You earn {n} before commission.", { n: rs(profit) }) : t("Only you and KMO see this.")} keyboardType="numeric" value={buy} onChangeText={(x) => setBuy(numeric(x))} />
            <View style={{ gap: 8 }}>
              <T w="s" z={14}>{t("Video")}</T>
              {video ? (
                <View style={[S.between, { gap: 10 }]}>
                  <T c={C.mut} style={S.flex}>{video.picked ? t("New video chosen") : t("This product has a video")}</T>
                  <Link color={C.bad} label={t("Remove")} onPress={() => setVideo(null)} />
                </View>
              ) : (
                <Btn kind="soft" icon="play" label={t("Choose a video")} onPress={() => void pickVideo().then((v) => v && setVideo({ picked: v }), () => toast(t("Couldn't open the video. Please try another one.")))} />
              )}
            </View>
            <Field label={t("About the product in Urdu")} multiline value={aboutUr} onChangeText={setAboutUr} style={{ textAlign: "right", writingDirection: "rtl" }} />
            <Field label={t("Brand")} value={brand} onChangeText={setBrand} />
            <Field label={t("Weight (grams)")} keyboardType="number-pad" value={weight} onChangeText={(x) => setWeight(x.replace(/\D/g, ""))} />
            <Field label={t("Tell me when stock is below")} keyboardType="number-pad" value={low} onChangeText={(x) => setLow(x.replace(/\D/g, ""))} />
            <Field label={t("Search words")} hint={t("Put a comma between words.")} value={tags} onChangeText={setTags} />
            <Field label={t("Google title")} hint={t("The title people see in Google. Leave empty to use the product name.")} value={seo.title} onChangeText={(x) => setSeo({ ...seo, title: x })} />
            <Field label={t("Google description")} multiline value={seo.text} onChangeText={(x) => setSeo({ ...seo, text: x })} />
          </>
        ) : null}
      </Box>
      {p ? <Btn kind="danger" icon="trash" label={p.status === "archived" ? t("Delete for good") : t("Remove product")} onPress={() => setSheet("delete")} /> : null}

      <Sheet open={sheet === "photo"} onClose={() => setSheet(null)} title={t("Add photos")}>
        <Btn icon="camera" label={t("Open camera")} onPress={() => void add(takePhoto)} />
        <Btn kind="soft" icon="grid" label={t("Choose from gallery")} onPress={() => void add(() => pickPhotos())} />
      </Sheet>
      <Sheet open={!!at} onClose={() => setImg(null)} title={t("Photo")}>
        {at ? (
          <>
            <Photo url={at.url} width={600} fit="contain" style={{ height: 220, borderRadius: 22 }} />
            {colours.length ? (
              <View style={{ gap: 8 }}>
                <T w="s" z={14}>{t("Which colour is this?")}</T>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <Pill soft label={t("All colours")} on={!at.colour} onPress={() => setImgs((x) => x.map((i) => (i.key === at.key ? { ...i, colour: null } : i)))} />
                  {colours.map((c) => <Pill key={c} soft label={c} on={at.colour === c} onPress={() => setImgs((x) => x.map((i) => (i.key === at.key ? { ...i, colour: c } : i)))} />)}
                </View>
              </View>
            ) : null}
            {imgs[0] !== at ? <Btn kind="soft" label={t("Make it the main photo")} onPress={() => { setImgs((x) => [at, ...x.filter((i) => i !== at)]); setImg(null); }} /> : null}
            <Btn kind="danger" icon="trash" label={t("Remove photo")} onPress={() => { setImgs((x) => x.filter((i) => i !== at)); setImg(null); }} />
            <Btn label={t("Done")} onPress={() => setImg(null)} />
          </>
        ) : null}
      </Sheet>
      <CatSheet open={sheet === "cat"} onClose={() => setSheet(null)} name={name} value={cat} onPick={(c) => { setCat(c); setSheet(null); }} />
      <OptSheet open={sheet === "opt"} onClose={() => setSheet(null)} have={opts} onAdd={(x) => { setOpts((l) => [...l, ...x]); setSheet(null); }} />
      <Sheet open={sheet === "delete"} onClose={() => setSheet(null)} title={p?.status === "archived" ? t("Delete for good?") : t("Remove this product?")}>
        <T c={C.mut}>{p?.status === "archived" ? t("The product, its photos and options will be gone. You can't undo this.") : t("Customers won't see it any more. You can find it under Removed.")}</T>
        <Btn kind="danger" label={t("Yes, remove")} busy={gone.isPending} onPress={() => gone.mutate()} />
        <Btn kind="soft" label={t("Go back")} onPress={() => setSheet(null)} />
      </Sheet>
    </Page>
  );
}

function CatSheet({ open, onClose, name, value, onPick }: { open: boolean; onClose: () => void; name: string; value: string; onPick: (id: string) => void }) {
  const { t } = useLang();
  const { data: v } = useVendor();
  const cats = useAllCategories().data ?? [];
  const { data: mine } = useQuery({ queryKey: ["vendor-categories", v?.id], queryFn: () => listVendorCategories(supabase, v!.id), enabled: !!v && open, staleTime: 60 * 60_000 });
  const [text, setText] = useState("");
  const own = new Set((mine ?? []).map((c) => c.id));
  const word = text.trim();
  const parents = cats.filter((c) => !c.parent_id).sort((a, b) => Number(own.has(b.id)) - Number(own.has(a.id)) || a.name.localeCompare(b.name));
  const row = (id: string, label: string, sub?: string) => <Option key={id} first on={id === value} label={label} text={sub} onPress={() => onPick(id)} />;
  return (
    <Sheet open={open} onClose={onClose} title={t("Choose a category")}>
      <Field placeholder={t("Search, e.g. shoes")} value={text} onChangeText={setText} autoCorrect={false} />
      {word ? null : suggestCategories(name, cats).length ? (
        <View>
          <T w="b" z={13} c={C.mut}>{t("Best match")}</T>
          {suggestCategories(name, cats).map((c) => row(c.id, c.name, categoryPath(cats, c.id)))}
        </View>
      ) : null}
      {parents.map((g) => {
        const kids = cats.filter((c) => c.parent_id === g.id);
        // a main category without sub-categories can hold products itself
        const list = (kids.length ? kids : [g]).filter((c) => !word || categoryMatchesSearch(c, word) || (kids.length > 0 && g.name.toLowerCase().includes(word.toLowerCase())));
        return list.length ? (
          <View key={g.id}>
            <T w="b" z={13} c={C.mut}>{g.name}</T>
            {list.map((c) => row(c.id, c.name))}
          </View>
        ) : null;
      })}
    </Sheet>
  );
}

const TYPES = ["Size", "Colour", "Colour + Size", "Other"] as const;
function OptSheet({ open, onClose, have, onAdd }: { open: boolean; onClose: () => void; have: Opt[]; onAdd: (x: Opt[]) => void }) {
  const { t } = useLang();
  const [type, setType] = useState<(typeof TYPES)[number]>("Size");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [qty, setQty] = useState("");
  const list = (x: string) => [...new Set(x.split(",").map((y) => y.trim()).filter(Boolean))];
  const made: [string, string][] =
    type === "Size" ? splitSizes(a).map((v) => ["Size", v])
    : type === "Colour" ? list(a).map((v) => ["Colour", v])
    : type === "Colour + Size" ? list(a).flatMap((c) => splitSizes(b).map((s): [string, string] => [`Colour${OPTION_SEPARATOR}Size`, `${c}${OPTION_SEPARATOR}${s}`]))
    : b.trim() ? list(a).map((v) => [b.trim(), v])
    : [];
  const fresh = made.filter(([n, v]) => !have.some((o) => o.name.toLowerCase() === n.toLowerCase() && o.value.toLowerCase() === v.toLowerCase()));
  const add = () => {
    onAdd(fresh.map(([name, value]) => ({ key: crypto.randomUUID(), name, value, qty })));
    setA("");
    setB("");
    setQty("");
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("Add sizes or colours")}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{TYPES.map((x) => <Pill key={x} soft label={t(x)} on={x === type} onPress={() => setType(x)} />)}</View>
      {type === "Other" ? <Field label={t("What does the customer choose?")} placeholder={t("e.g. Storage")} value={b} onChangeText={setB} /> : null}
      {type === "Size" ? <Field label={t("Sizes")} placeholder="S, M, L, XL" hint={t("Put a comma between them.")} value={a} onChangeText={setA} autoCapitalize="characters" /> : null}
      {type === "Colour" || type === "Colour + Size" ? <Field label={t("Colours")} placeholder="Black, White, Maroon" hint={t("Put a comma between them.")} value={a} onChangeText={setA} /> : null}
      {type === "Colour + Size" ? <Field label={t("Sizes")} placeholder="S, M, L, XL" value={b} onChangeText={setB} autoCapitalize="characters" /> : null}
      {type === "Other" ? <Field label={t("Choices")} placeholder="64 GB, 128 GB" hint={t("Put a comma between them.")} value={a} onChangeText={setA} /> : null}
      <Field label={t("How many of each?")} placeholder={t("Leave empty if you don't count it")} keyboardType="number-pad" value={qty} onChangeText={(x) => setQty(x.replace(/\D/g, ""))} />
      <Btn label={fresh.length ? t("Add {n}", { n: fresh.length }) : t("Add")} disabled={!fresh.length} onPress={add} />
    </Sheet>
  );
}
