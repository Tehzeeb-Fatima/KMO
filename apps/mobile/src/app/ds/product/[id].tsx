import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { removeStoreItem, setStoreItem, STORE_BASE_URL, type DropshipProductDetail } from "@kmo/shared/api";
import { variantLabel } from "@kmo/shared/lib/variant-options";
import { addDraft, useDraft } from "@/lib/draft-order";
import { useDsProduct, useMe, useRates, useStoreItems } from "@/lib/dropship";
import { friendlyError } from "@/lib/friendly-error";
import { postCaption } from "@/lib/post-kit";
import { supabase } from "@/lib/supabase";
import { useLang } from "@/lib/i18n";
import { saveToGallery, sharePost } from "@/lib/media";
import { C, rs, S } from "@/lib/theme";
import { Box, Btn, Empty, Failed, Field, Line, Link, Loading, Page, Photo, Pill, Qty, T, Tag } from "@/ui/kit";
import { useToast } from "@/ui/overlay";
import { FreeDelivery } from "@/ui/ds-delivery";

export default function DsProduct() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLang();
  const router = useRouter();
  const q = useDsProduct(id);
  if (!q.data)
    return (
      <Page title={t("Product")}>
        {q.isPending ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : <Empty title={t("This product is no longer here")} text={t("KMO stopped offering it to dropshippers.")} action={t("See other products")} onPress={() => router.replace("/ds/products")} />}
      </Page>
    );
  return <Detail p={q.data} />;
}

function Detail({ p }: { p: DropshipProductDetail }) {
  const { t, locale } = useLang();
  const router = useRouter();
  const toast = useToast();
  const { data: rates } = useRates();
  const [at, setAt] = useState(0);
  // empty: the dropshipper writes their own price
  const [price, setPrice] = useState("");
  const [opt, setOpt] = useState<string | null>(p.variants.length === 1 ? p.variants[0].id : null);
  const [n, setN] = useState(1);
  const [busy, setBusy] = useState<"share" | "save" | "wa" | null>(null);
  const [lang, setLang] = useState<"en" | "ur">("en");
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: storeItems } = useStoreItems();
  const inStore = storeItems?.find((x) => x.product_id === p.id) ?? null;

  const cost = Number(p.dropship_price);
  const sell = Number(price) || 0;
  const fee = rates ? Math.round(sell * rates.commissionRate) / 100 : 0;
  const profit = sell - cost - fee - (rates?.deliveryFee ?? 0);
  const v = p.variants.find((x) => x.id === opt);
  const left = v ? v.stock_quantity : p.stock_quantity;
  const out = left !== null && left <= 0;
  const about = (locale === "ur" && p.description_ur) || p.description;
  // what the customer sees: never the cost or KMO's price
  const postPrice = sell || Number(inStore?.sell_price ?? 0) || Number(p.price);
  const link = me?.store_on && me.store_slug && inStore ? `${STORE_BASE_URL}${me.store_slug}?p=${p.id}` : null;
  const text = postCaption(p, postPrice, lang, link);
  const copy = async () => {
    await Clipboard.setStringAsync(text);
  };
  // photos and the caption together; WhatsApp shows the text under the photos (chats and Status)
  const post = async (whatsapp: boolean) => {
    setBusy(whatsapp ? "wa" : "share");
    try {
      const r = await sharePost(p.images, text, p.name, whatsapp);
      if (r === "copied") toast(t("Details copied. Paste them with the photo."));
    } catch (e) {
      toast(String(e).includes("whatsapp-missing") ? t("WhatsApp is not on this phone.") : t("Couldn't share the photo. Please try again."));
    } finally {
      setBusy(null);
    }
  };
  const store = useMutation({
    mutationFn: (add: boolean) => (add ? setStoreItem(supabase, me!.id, p.id, sell) : removeStoreItem(supabase, me!.id, p.id)),
    onSuccess: async (_, add) => {
      await qc.invalidateQueries({ queryKey: ["my-store-items"] });
      toast(add ? t("In your store at {n}", { n: rs(sell) }) : t("Removed from your store"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  const save = async () => {
    setBusy("save");
    try {
      const got = await saveToGallery(p.images, p.name);
      toast(got === null ? t("Allow photos in your phone's settings first.") : t("{n} photos saved in your gallery", { n: got }));
    } catch {
      toast(t("Couldn't save the photos. Please try again."));
    } finally {
      setBusy(null);
    }
  };
  const inOrder = useDraft().length;
  const order = (stay: boolean) => {
    if (!sell) return toast(t("Write your price first"));
    if (p.variants.length && !v) return toast(t("Choose an option first"));
    if (sell < cost) return toast(t("Your price can't be below your cost"));
    addDraft({ product_id: p.id, variant_id: v?.id ?? null, name: p.name, option: v ? variantLabel(v) : null, image: p.images[0] ?? null, quantity: n, dropship_price: cost, sell_price: sell, max: left });
    if (stay) toast(t("Added to the order"));
    else router.push("/ds/new");
  };

  return (
    <Page title={t("Product")} footer={<Btn icon="plus" label={out ? t("Out of stock") : t("Order for a customer")} disabled={out} onPress={() => order(false)} style={{ flex: 1 }} />}>
      <Box style={{ padding: 10, gap: 10 }}>
        <Photo url={p.images[at]} width={900} fit="contain" alt={p.name} style={{ width: "100%", aspectRatio: 1, borderRadius: 20 }} />
        {p.images.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {p.images.map((u, i) => (
              <Pressable key={u} accessibilityRole="button" accessibilityLabel={t("Photo {n}", { n: i + 1 })} accessibilityState={{ selected: i === at }} onPress={() => setAt(i)}>
                <Photo url={u} width={160} style={{ width: 62, height: 62, borderRadius: 16, borderWidth: 2, borderColor: i === at ? C.pri : "transparent" }} />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </Box>

      <Box title={t("Ready post")} style={{ gap: 10 }}>
        <T z={13} c={C.mut}>{t("Photos and this text go together. On WhatsApp, choose a chat or My status.")}</T>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pill soft on={lang === "en"} label="English" onPress={() => setLang("en")} />
          <Pill soft on={lang === "ur"} label="اردو" onPress={() => setLang("ur")} />
        </View>
        <View style={{ backgroundColor: C.bg, borderRadius: 14, padding: 12 }}>
          <T z={14} selectable>{text}</T>
        </View>
        {!link ? <T z={12.5} c={C.mut}>{t("Add this product to your store to put your order link in the post.")}</T> : null}
        {p.images.length ? (
          <>
            <Btn icon="chat" label={t("Send on WhatsApp")} busy={busy === "wa"} disabled={!!busy && busy !== "wa"} onPress={() => void post(true)} style={{ minHeight: 48 }} />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Btn kind="soft" icon="share" label={t("Other apps")} busy={busy === "share"} disabled={!!busy && busy !== "share"} onPress={() => void post(false)} style={{ flex: 1, minHeight: 48, paddingHorizontal: 10 }} />
              <Btn kind="soft" icon="save" label={t("Save photos")} busy={busy === "save"} disabled={!!busy && busy !== "save"} onPress={() => void save()} style={{ flex: 1, minHeight: 48, paddingHorizontal: 10 }} />
            </View>
          </>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Btn kind="soft" icon="copy" label={t("Copy text")} onPress={() => void copy().then(() => toast(t("Copied")))} style={{ flex: 1, minHeight: 48, paddingHorizontal: 10 }} />
          {p.video_url ? <Btn kind="soft" icon="play" label={t("Video")} onPress={() => void Linking.openURL(p.video_url!)} style={{ flex: 1, minHeight: 48, paddingHorizontal: 10 }} /> : null}
        </View>
      </Box>

      <Box style={{ gap: 8 }}>
        {p.category_name ? <T z={13} c={C.mut}>{p.category_name}</T> : null}
        <T w="b" z={20} accessibilityRole="header">{p.name}</T>
        <Tag kind={out ? "danger" : "success"} label={out ? t("Out of stock") : left === null ? t("Available") : t("{n} in stock", { n: left })} />
      </Box>

      <Box title={t("Set your price")} style={{ gap: 6 }}>
        <Field label={t("You sell it for (Rs.)")} keyboardType="numeric" placeholder={t("Write your price")} value={price} onChangeText={(x) => setPrice(x.replace(/[^0-9.]/g, ""))} hint={t("The KMO website price is {n}", { n: rs(p.price) })} error={sell > 0 && sell < cost ? t("Your price can't be below your cost") : null} />
        <View style={{ height: 4 }} />
        <Line k={t("Your cost")} v={`- ${rs(cost)}`} />
        {rates ? (
          <>
            <Line k={t("KMO delivery (you pay)")} v={rates.deliveryFee > 0 ? `- ${rs(rates.deliveryFee)}` : t("Free")} />
            {rates.commissionRate > 0 ? <Line k={t("KMO commission ({n}%)", { n: rates.commissionRate })} v={`- ${rs(fee)}`} /> : null}
          </>
        ) : null}
        <Line strong k={t("You earn")} v={sell ? rs(profit) : "—"} color={!sell ? C.mut : profit >= 0 ? C.ok : C.bad} />
        {rates ? <FreeDelivery free={!(rates.deliveryFee > 0)} /> : null}
      </Box>

      <Box title={t("Your store")} style={{ gap: 10 }}>
        {inStore ? (
          <T z={14}>{t("In your store at {n}", { n: rs(inStore.sell_price) })}</T>
        ) : (
          <T z={13} c={C.mut}>{t("Put this product in your store at your price. Customers order from your store link.")}</T>
        )}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Btn
            kind={inStore ? "soft" : undefined}
            icon="store"
            label={inStore ? t("Update price") : t("Add to my store")}
            busy={store.isPending && store.variables}
            disabled={!sell || sell < cost || (!!inStore && Number(inStore.sell_price) === sell)}
            onPress={() => store.mutate(true)}
            style={{ flex: 1, minHeight: 48, paddingHorizontal: 10 }}
          />
          {inStore ? <Btn kind="soft" icon="trash" label={t("Remove")} busy={store.isPending && !store.variables} onPress={() => store.mutate(false)} style={{ flex: 1, minHeight: 48, paddingHorizontal: 10 }} /> : null}
        </View>
        {!sell ? <T z={12.5} c={C.mut}>{t("Write your price above first.")}</T> : null}
        {me && !me.store_on ? <Link label={t("Set up your store link")} onPress={() => router.push("/ds/store")} /> : null}
      </Box>

      {p.variants.length ? (
        <Box title={t("Choose an option")}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {p.variants.map((x) => {
              const none = x.stock_quantity !== null && x.stock_quantity <= 0;
              return <Pill key={x.id} soft on={x.id === opt} label={none ? `${x.option_value} (${t("Out of stock")})` : x.stock_quantity === null ? x.option_value : `${x.option_value} (${x.stock_quantity})`} onPress={() => { setOpt(x.id); setN(1); }} />;
            })}
          </View>
        </Box>
      ) : null}
      <Box style={S.between}>
        <T w="b">{t("How many?")}</T>
        <Qty n={n} set={setN} max={left} label={p.name} />
      </Box>
      {out ? null : (
        <Box style={{ gap: 8 }}>
          <T z={13} c={C.mut}>{t("Is your customer buying more than one product?")}</T>
          <Btn kind="soft" label={t("Add and keep looking")} onPress={() => order(true)} style={{ minHeight: 48 }} />
          {inOrder ? <Link label={t(inOrder === 1 ? "See the order (1 product)" : "See the order ({n} products)", { n: inOrder })} onPress={() => router.push("/ds/new")} /> : null}
        </Box>
      )}
      {about ? <Box title={t("About the product")}><T c={C.mut} selectable>{about}</T></Box> : null}
    </Page>
  );
}
