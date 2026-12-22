import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { listMyOrders, RETURN_STATUS_LABEL } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { ORDER_STATUS_META } from "@kmo/shared/lib/order-status";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, day, rs, S } from "@/lib/theme";
import { Btn, Empty, Failed, Header, Loading, Pill, T, Tag } from "@/ui/kit";
import { NeedLogin } from "@/ui/need-login";

const DONE = ["delivered", "cancelled", "returned"];

export default function Orders() {
  const { t } = useLang();
  const router = useRouter();
  return (
    <NeedLogin back={false} title={t("My orders")} text={t("Your orders and their delivery status show here.")} extra={<Btn kind="soft" icon="truck" label={t("Track an order without login")} onPress={() => router.push("/track")} style={{ backgroundColor: C.white }} />}>
      <OrderList />
    </NeedLogin>
  );
}

function OrderList() {
  const router = useRouter();
  const { t } = useLang();
  const { user } = useAuth();
  const [tab, setTab] = useState<"all" | "open" | "done">("all");
  const q = useQuery({ queryKey: ["my-orders", user?.id], queryFn: () => listMyOrders(supabase) });
  const list = (q.data ?? []).filter((o) => tab === "all" || DONE.includes(o.status) === (tab === "done"));
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header back={false} title={t("My orders")} />
      <FlatList
        data={list}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: 16, paddingTop: 6, gap: 10, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={C.pri} />}
        ListHeaderComponent={
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pill label={t("All")} on={tab === "all"} onPress={() => setTab("all")} />
            <Pill label={t("On the way")} on={tab === "open"} onPress={() => setTab("open")} />
            <Pill label={t("Finished")} on={tab === "done"} onPress={() => setTab("done")} />
          </View>
        }
        ListEmptyComponent={
          q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : <Empty title={t("No orders here yet")} action={t("Start shopping")} onPress={() => router.navigate("/")} />
        }
        renderItem={({ item: o }) => {
          const meta = ORDER_STATUS_META[o.status];
          return (
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/order/[id]", params: { id: o.id } })} style={({ pressed }) => [S.box, { gap: 10, opacity: pressed ? 0.75 : 1 }]}>
              <View style={[S.between, { gap: 10 }]}>
                <View style={S.flex}>
                  <T w="b" numberOfLines={1}>{o.vendors?.store_name ?? t("Order")}</T>
                  <T z={13} c={C.mut}>{o.order_number} · {day(o.created_at)}</T>
                </View>
                <Tag label={t(o.returns?.[0] ? RETURN_STATUS_LABEL[o.returns[0].status] : meta.label)} kind={o.returns?.[0] ? "warning" : meta.variant} />
              </View>
              <T z={14} c={C.mut} numberOfLines={2}>{o.order_items.map((i) => `${i.quantity} × ${i.product_name}`).join(", ")}</T>
              <View style={S.between}>
                <T w="x" c={C.pri}>{rs(o.total)}</T>
                <T w="b" z={14} c={C.priLight}>{t("See details")}</T>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
