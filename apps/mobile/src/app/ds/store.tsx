import * as Clipboard from "expo-clipboard";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Linking, View } from "react-native";
import { isStoreSlug, removeStoreItem, STORE_BASE_URL, storeSlugFrom, updateMyStore } from "@kmo/shared/api";
import { useMe, useStoreItems } from "@/lib/dropship";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { Box, Btn, Field, Loading, Note, Page, T } from "@/ui/kit";
import { useToast } from "@/ui/overlay";
import { Toggle } from "@/ui/partner";

/** The dropshipper's own store page: its name, link, on/off, and the products in it. */
export default function DsStore() {
  const { t } = useLang();
  const toast = useToast();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe().data!; // opens only with a dropship account
  const items = useStoreItems();
  const [name, setName] = useState(me.store_name ?? me.business_name ?? "");
  const [slug, setSlug] = useState(me.store_slug ?? storeSlugFrom(me.business_name || me.full_name));
  const [on, setOn] = useState(me.store_on || !me.store_slug);
  const saved = !!me.store_slug && me.store_slug === slug && (me.store_name ?? "") === name.trim() && me.store_on === on;
  const link = `${STORE_BASE_URL}${me.store_slug ?? slug}`;
  const slugOk = isStoreSlug(slug);

  const save = useMutation({
    mutationFn: () => updateMyStore(supabase, me.id, { store_slug: slug, store_name: name.trim(), store_on: on }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["my-dropshipper"] });
      toast(t("Saved"));
    },
    onError: (e) => toast(e instanceof Error && e.message.startsWith("This link") ? t(e.message) : t(friendlyError(e))),
  });
  const remove = useMutation({
    mutationFn: (productId: string) => removeStoreItem(supabase, me.id, productId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-store-items"] }),
    onError: (e) => toast(t(friendlyError(e))),
  });
  const invite = t("Shop from my store. Cash on delivery:") + `\n${link}`;

  return (
    <Page
      title={t("My store")}
      footer={<Btn icon="check" label={t("Save")} busy={save.isPending} disabled={saved || !name.trim() || !slugOk} onPress={() => save.mutate()} style={{ flex: 1 }} />}
    >
      <Note kind="soft">{t("Only people you send this link to can see your store. It is not on the KMO website, and your prices stay yours.")}</Note>

      <Box style={{ gap: 14 }}>
        <Field label={t("Store name")} placeholder={t("e.g. Ayesha Collection")} value={name} onChangeText={(x) => { setName(x); if (!me.store_slug) setSlug(storeSlugFrom(x)); }} maxLength={40} />
        <Field
          label={t("Store link")}
          value={slug}
          onChangeText={(x) => setSlug(x.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30))}
          autoCapitalize="none"
          autoCorrect={false}
          hint={`${STORE_BASE_URL}${slug || "…"}`}
          error={slug && !slugOk ? t("3 to 30 letters or numbers, with dashes between words.") : null}
        />
        <Toggle on={on} set={setOn} label={t("Store is open")} text={t("When it is closed, the link shows nothing.")} />
      </Box>

      {me.store_slug && me.store_on ? (
        <Box title={t("Your link")} style={{ gap: 10 }}>
          <T selectable z={14} c={C.pri}>{link}</T>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Btn kind="soft" icon="copy" label={t("Copy")} onPress={() => void Clipboard.setStringAsync(link).then(() => toast(t("Copied")))} style={{ flex: 1, minHeight: 48, paddingHorizontal: 10 }} />
            <Btn kind="soft" icon="globe" label={t("Open")} onPress={() => void Linking.openURL(link)} style={{ flex: 1, minHeight: 48, paddingHorizontal: 10 }} />
          </View>
          <Btn icon="chat" label={t("Send on WhatsApp")} onPress={() => void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(invite)}`)} style={{ minHeight: 48 }} />
        </Box>
      ) : null}

      <Box title={t("Products in your store")} style={{ gap: 4 }}>
        {items.isLoading ? (
          <Loading />
        ) : !items.data?.length ? (
          <View style={{ gap: 10 }}>
            <T z={13} c={C.mut}>{t("No products yet. Open a product, write your price and tap \"Add to my store\".")}</T>
            <Btn kind="soft" icon="tag" label={t("See products")} onPress={() => router.navigate("/ds/products")} style={{ minHeight: 48 }} />
          </View>
        ) : (
          items.data.map((x, i) => (
            <View key={x.product_id} style={[S.row, { gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: C.line }]}>
              <View style={S.flex}>
                <T w="s" numberOfLines={2} onPress={() => router.push(`/ds/product/${x.product_id}`)}>{x.products?.name ?? t("Product")}</T>
                <T z={13} c={C.mut}>{rs(x.sell_price)}</T>
              </View>
              <Btn kind="soft" label={t("Remove")} busy={remove.isPending && remove.variables === x.product_id} onPress={() => remove.mutate(x.product_id)} style={{ minHeight: 40, paddingHorizontal: 14 }} />
            </View>
          ))
        )}
      </Box>
    </Page>
  );
}
