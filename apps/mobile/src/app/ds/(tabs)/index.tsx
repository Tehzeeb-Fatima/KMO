import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { RefreshControl, ScrollView, View } from "react-native";
import { listDropshipCatalog, listDropshipList } from "@kmo/shared/api";
import { DS_STATUS, useDsOrders, useLeaderboard, useLevel, useMe, useWallet } from "@/lib/dropship";
import { useLang } from "@/lib/i18n";
import { useItemPhotos, useUnread } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, day, rs } from "@/lib/theme";
import { DsCard } from "@/ui/ds-card";
import { Box, Loading, MenuRow, Note, Section, T } from "@/ui/kit";
import { Hero, OrderRow, Parts, Stat, type Part } from "@/ui/partner";

const PARTS: Part[] = [
  ["tag", "Products", "/ds/products"],
  ["plus", "New order", "/ds/new"],
  ["box", "Orders", "/ds/orders"],
  ["wallet", "Wallet", "/ds/wallet"],
  ["cash", "Payment account", "/ds/payout"],
  ["user", "My profile", "/ds/details"],
  ["star", "Rewards", "/ds/rewards"],
  ["store", "My store", "/ds/store"],
  ["chat", "Messages", "/messages"],
  ["help", "Help", "/help"],
];

export default function DsHome() {
  const router = useRouter();
  const { t } = useLang();
  const { data: me } = useMe();
  const w = useWallet();
  const orders = useDsOrders();
  const unread = useUnread();
  const top = useQuery({ queryKey: ["dropship-catalog", "home"], queryFn: () => listDropshipCatalog(supabase, { limit: 10 }), staleTime: 10 * 60_000 });
  const month = new Date();
  month.setDate(1);
  month.setHours(0, 0, 0, 0);
  const mine = (orders.data ?? []).filter((o) => o.status === "approved" && new Date(o.created_at) >= month);
  const last = (orders.data ?? []).slice(0, 3);
  const pay = (orders.data ?? []).filter((o) => o.status === "awaiting_payment");
  const photo = useItemPhotos(last.map((o) => ({ order_items: o.dropship_order_items })));
  const hot = useQuery({ queryKey: ["dropship-list", "trending", "home"], queryFn: () => listDropshipList(supabase, "trending", { limit: 10 }), staleTime: 10 * 60_000 });
  const level = useLevel().data;
  const board = useLeaderboard(0).data;
  const myRank = board?.find((r) => r.is_me);
  const reload = () => Promise.all([w.refetch(), orders.refetch(), top.refetch(), hot.refetch()]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }} refreshControl={<RefreshControl refreshing={w.isRefetching} tintColor={C.white} onRefresh={() => void reload()} />}>
        <Hero name={me?.business_name || me?.full_name || ""} sub={t("Dropshipper")} unread={unread > 0} onAccount={() => router.push("/ds/account")}>
          <T z={14} c="#e6daf0">{t("Profit from this month's orders")}</T>
          <T w="x" z={38} c={C.white} numberOfLines={1} adjustsFontSizeToFit>{orders.data ? rs(mine.reduce((n, o) => n + Number(o.profit), 0)) : "…"}</T>
          <T z={14} c="#e6daf0">{t(mine.length === 1 ? "1 order accepted" : "{n} orders accepted", { n: mine.length })}</T>
        </Hero>
        <View style={{ paddingHorizontal: 16, gap: 10, marginTop: -30 }}>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Stat label={t("In your wallet")} value={w.data ? rs(w.data.balance) : "…"} color={Number(w.data?.balance) < 0 ? C.bad : C.ok} text={w.data && Number(w.data.balance) > 0 ? t("Next payment {d}", { d: day(w.data.next_payout) }) : undefined} />
            <Stat label={t("On the way")} value={w.data ? rs(w.data.on_the_way) : "…"} text={t("Added after delivery")} />
          </View>
          {pay.length ? <Note>{pay.length === 1 ? t("Order {n} is waiting for your payment.", { n: pay[0].order_number }) : t("{n} orders are waiting for your payment.", { n: pay.length })}</Note> : null}
          <Box style={{ paddingVertical: 6 }}>
            <MenuRow
              first
              icon="star"
              label={level?.enabled && level.level ? t("Level: {l}", { l: level.level.name }) : t("Weekly top sellers")}
              sub={myRank ? t("You are number {n} this week", { n: myRank.rank }) : board?.[0] ? t("Number 1 this week: {n}", { n: board[0].name }) : t("Sell this week to join the top sellers")}
              onPress={() => router.push("/ds/rewards")}
            />
          </Box>
          {me && !me.payout_method ? <Box style={{ paddingVertical: 6 }}><MenuRow first icon="wallet" label={t("Add your payment account")} sub={t("So KMO can send your profit")} onPress={() => router.push("/ds/payout")} /></Box> : null}
        </View>

        <Section title={t("Manage your account")} />
        <View style={{ paddingHorizontal: 16 }}><Parts list={PARTS} /></View>

        {hot.data?.length ? (
          <>
            <Section title={`🔥 ${t("Selling most")}`} action={t("See all")} onPress={() => router.navigate("/ds/products")} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}>
              {hot.data.map((p) => <DsCard key={p.product_id} p={p} width={170} />)}
            </ScrollView>
          </>
        ) : null}

        <Section title={t("New products to sell")} action={t("See all")} onPress={() => router.navigate("/ds/products")} />
        {top.isLoading ? <Loading /> : top.data?.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}>
            {top.data.map((p) => <DsCard key={p.product_id} p={p} width={170} />)}
          </ScrollView>
        ) : <T c={C.mut} style={{ paddingHorizontal: 16 }}>{t("No products yet. KMO is adding them.")}</T>}

        <Section title={t("Your last orders")} action={last.length ? t("See all") : undefined} onPress={() => router.navigate("/ds/orders")} />
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          {last.length ? last.map((o) => (
            <OrderRow key={o.id} photo={photo(o.dropship_order_items[0])} small={o.order_number} name={o.customer_name} text={o.city} money={`+${rs(o.profit)}`} moneyColor={C.ok} tag={t(DS_STATUS[o.status].label)} kind={DS_STATUS[o.status].kind} onPress={() => router.push({ pathname: "/ds/order/[id]", params: { id: o.id } })} />
          )) : (
            <Box style={{ gap: 12 }}>
              <T w="b" z={17}>{t("How it works")}</T>
              {["Share a product photo on WhatsApp or Facebook.", "Your customer orders from you at your price.", "Put the order here. KMO packs and delivers it.", "Your profit comes to your wallet after delivery."].map((x, i) => (
                <View key={x} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                  <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: C.tint2, alignItems: "center", justifyContent: "center" }}><T w="b" c={C.pri}>{i + 1}</T></View>
                  <T style={{ flex: 1 }}>{t(x)}</T>
                </View>
              ))}
            </Box>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
