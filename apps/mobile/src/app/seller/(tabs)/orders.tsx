import { useMutation } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { requestCourierBooking } from "@kmo/shared/api";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { bucketOf, buyer, canBook, orderTag, useItemPhotos, useRefreshOrders, useVendorOrders, type Bucket } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, day, rs } from "@/lib/theme";
import { Btn, Empty, Failed, Field, Footer, Header, Loading, T } from "@/ui/kit";
import { useToast } from "@/ui/overlay";
import { Choices, OrderRow } from "@/ui/partner";

type Tab = Bucket | "all";
const TABS: [Tab, string][] = [["new", "New"], ["pack", "To pack"], ["packed", "Packed"], ["way", "On the way"], ["done", "Delivered"], ["off", "Cancelled or returned"], ["all", "All"]];

export default function SellerOrders() {
  const { f } = useLocalSearchParams<{ f?: Tab }>();
  const router = useRouter();
  const { t } = useLang();
  const toast = useToast();
  const refresh = useRefreshOrders();
  const q = useVendorOrders();
  const [tab, setTab] = useState<Tab>(f ?? "new");
  const [text, setText] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (f) setTab(f);
  }, [f]);

  const all = q.data ?? [];
  const word = text.trim().toLowerCase();
  // a search looks through every order, whatever list is open
  const list = all.filter((o) => (word ? [o.order_number, o.ship_name, o.ship_phone].some((x) => x?.toLowerCase().includes(word)) : tab === "all" || bucketOf(o) === tab));
  const photo = useItemPhotos(list.slice(0, 60));
  const picking = !word && (tab === "pack" || tab === "packed") && list.some(canBook);
  const chosen = [...sel].filter((id) => list.some((o) => o.id === id && canBook(o)));

  const book = useMutation({
    mutationFn: () => requestCourierBooking(supabase, chosen),
    onSuccess: async () => {
      toast(t("{n} sent to KMO for booking", { n: chosen.length }));
      setSel(new Set());
      await refresh();
    },
    onError: (e) => toast(t(friendlyError(e))),
  });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header back={false} title={t("Orders")} />
      <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 10 }}>
        <Field placeholder={t("Search order number, name or phone")} value={text} onChangeText={setText} autoCorrect={false} returnKeyType="search" style={{ backgroundColor: C.white }} />
        {word ? null : (
          <Choices
            list={TABS.map(([v, label]) => ({ v, label: t(label), n: v === "all" || v === "done" || v === "off" ? undefined : all.filter((o) => bucketOf(o) === v).length }))}
            value={tab}
            onPick={(v) => {
              setTab(v);
              setSel(new Set());
            }}
          />
        )}
      </View>
      <FlatList
        data={list}
        keyExtractor={(o) => o.id}
        extraData={sel}
        contentContainerStyle={{ padding: 16, paddingTop: 2, gap: 10, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} tintColor={C.pri} onRefresh={() => void q.refetch()} />}
        ListHeaderComponent={picking ? <T z={13} c={C.mut}>{t("Tick the parcels to book the courier for them together.")}</T> : undefined}
        ListEmptyComponent={q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : <Empty title={word ? t("No order found") : t("Nothing here")} text={word ? undefined : t("Orders show here as they move along.")} />}
        renderItem={({ item: o }) => {
          const tag = orderTag(o);
          const i = o.order_items[0];
          return (
            <OrderRow
              photo={photo(i)}
              small={`${o.order_number} · ${day(o.created_at)}`}
              name={t(buyer(o))}
              text={o.order_items.length > 1 ? t("{n} products", { n: o.order_items.length }) : `${i?.product_name ?? ""}${i && i.quantity > 1 ? ` × ${i.quantity}` : ""}`}
              money={rs(o.total)}
              tag={t(tag.label)}
              kind={tag.kind}
              onPress={() => router.push({ pathname: "/seller/order/[id]", params: { id: o.id } })}
              sel={sel.has(o.id)}
              onSel={
                picking && canBook(o)
                  ? () =>
                      setSel((s) => {
                        const n = new Set(s);
                        if (!n.delete(o.id)) n.add(o.id);
                        return n;
                      })
                  : undefined
              }
            />
          );
        }}
      />
      {chosen.length ? <Footer tabs><Btn icon="truck" label={t("Book courier for {n}", { n: chosen.length })} busy={book.isPending} onPress={() => book.mutate()} style={{ flex: 1 }} /></Footer> : null}
    </View>
  );
}
