import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import type { DropshipOrder } from "@kmo/shared/api";
import { DS_STATUS, useDsOrders } from "@/lib/dropship";
import { useLang } from "@/lib/i18n";
import { useItemPhotos } from "@/lib/seller";
import { C, day, rs } from "@/lib/theme";
import { Empty, Failed, Field, Header, Loading } from "@/ui/kit";
import { Choices, OrderRow } from "@/ui/partner";

type Tab = "all" | "open" | "approved" | "off";
const IN: Record<Tab, (o: DropshipOrder) => boolean> = {
  all: () => true,
  open: (o) => o.status === "awaiting_payment" || o.status === "pending",
  approved: (o) => o.status === "approved",
  off: (o) => o.status === "rejected" || o.status === "cancelled",
};
const TABS: [Tab, string][] = [["all", "All"], ["open", "Waiting"], ["approved", "Accepted"], ["off", "Not accepted or cancelled"]];

export default function DsOrders() {
  const { t } = useLang();
  const router = useRouter();
  const q = useDsOrders();
  const [tab, setTab] = useState<Tab>("all");
  const [text, setText] = useState("");
  const word = text.trim().toLowerCase();
  const list = (q.data ?? []).filter((o) => (word ? [o.order_number, o.customer_name, o.customer_phone].some((x) => x.toLowerCase().includes(word)) : IN[tab](o)));
  const photo = useItemPhotos(list.slice(0, 60).map((o) => ({ order_items: o.dropship_order_items })));
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header back={false} title={t("Orders")} />
      <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 10 }}>
        <Field placeholder={t("Search order number, name or phone")} value={text} onChangeText={setText} autoCorrect={false} returnKeyType="search" style={{ backgroundColor: C.white }} />
        {word ? null : <Choices list={TABS.map(([v, label]) => ({ v, label: t(label), n: v === "open" ? (q.data ?? []).filter(IN.open).length : undefined }))} value={tab} onPick={setTab} />}
      </View>
      <FlatList
        data={list}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: 16, paddingTop: 2, gap: 10, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} tintColor={C.pri} onRefresh={() => void q.refetch()} />}
        ListEmptyComponent={q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : <Empty title={t("No orders here")} text={t("When a customer buys from you, put the order in with the plus button.")} action={t("New order")} onPress={() => router.push("/ds/new")} />}
        renderItem={({ item: o }) => (
          <OrderRow photo={photo(o.dropship_order_items[0])} small={o.order_number} name={o.customer_name} text={`${o.city} · ${day(o.created_at)}`} money={IN.off(o) ? rs(o.sale_amount) : `+${rs(o.profit)}`} moneyColor={IN.off(o) ? C.mut : C.ok} tag={t(DS_STATUS[o.status].label)} kind={DS_STATUS[o.status].kind} onPress={() => router.push({ pathname: "/ds/order/[id]", params: { id: o.id } })} />
        )}
      />
    </View>
  );
}
