import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { getVendorCourierStatus, getVendorOverviewStats, getVendorPerformance, listVendorConversations, listVendorDeliveryRates, listVendorReferrals, updateMyVendor, VENDOR_TIER_LABEL } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { useLang } from "@/lib/i18n";
import { bucketOf, buyer, isLow, orderTag, useItemPhotos, useLiveSettings, useMyProducts, useUnread, useVendor, useVendorOrders } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { Icon, type IconName } from "@/ui/icon";
import { Box, Btn, Loading, MenuRow, Note, Section, T } from "@/ui/kit";
import { Hero, OrderRow, Parts, Stat, type Part } from "@/ui/partner";

// every part of the store's website panel, one tap away
const PARTS: Part[] = [
  ["box", "Orders", "/seller/orders"],
  ["tag", "Products", "/seller/products"],
  ["wallet", "Payments", "/seller/money"],
  ["gift", "Coupons", "/seller/coupons"],
  ["truck", "Shipping", "/seller/shipping"],
  ["chart", "Sales report", "/seller/report"],
  ["star", "Reviews", "/seller/reviews"],
  ["chat", "Messages", "/seller/messages"],
  ["store", "Store settings", "/seller/store"],
  ["user", "My profile", "/profile"],
  ["upload", "Bulk upload", "/seller/upload"],
  ["help", "Help", "/help"],
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const start = (back: number) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - back);
  return d.getTime();
};

export default function SellerHome() {
  const router = useRouter();
  const { t } = useLang();
  const { user } = useAuth();
  const { data: v } = useVendor();
  const q = useVendorOrders();
  const orders = q.data ?? [];
  const products = useMyProducts().data ?? [];
  const unread = useUnread();
  const { data: settings } = useLiveSettings();
  const { data: perf } = useQuery({ queryKey: ["vendor-performance", v?.id], queryFn: () => getVendorPerformance(supabase, v!.id), enabled: !!v, staleTime: 30 * 60_000 });
  const { data: chats } = useQuery({ queryKey: ["vendor-chats", v?.id], queryFn: () => listVendorConversations(supabase, v!.id), enabled: !!v });
  const { data: courier } = useQuery({ queryKey: ["vendor-courier", v?.id], queryFn: () => getVendorCourierStatus(supabase, v!.id), enabled: !!v, staleTime: 30 * 60_000 });

  const month = useQuery({ queryKey: ["vendor-overview", v?.id], queryFn: () => getVendorOverviewStats(supabase, v!.id), enabled: !!v });
  const { data: referred } = useQuery({ queryKey: ["vendor-referrals", v?.id], queryFn: () => listVendorReferrals(supabase, v!.id), enabled: !!v, staleTime: 60 * 60_000 });
  const { data: rates } = useQuery({ queryKey: ["vendor-delivery-rates", v?.id], queryFn: () => listVendorDeliveryRates(supabase, v!.id), enabled: !!v });
  const qc = useQueryClient();
  const seen = useMutation({
    mutationFn: () => updateMyVendor(supabase, v!.id, { dc_reminder_acknowledged: true }),
    onSuccess: (row) => qc.setQueryData(["my-vendor", user?.id], row),
  });
  // the website's reminder about delivery charges, until the store has looked at them once
  const own = !!settings?.dc_reminder_enabled;
  const remind = v && !v.dc_reminder_acknowledged && settings && rates && (own || settings.dc_info_popup_enabled)
    ? own ? (rates.length ? "Check your delivery charges once, to be sure they are right." : "You have not set a delivery charge yet. Set what customers pay for delivery.")
      : "KMO sets the delivery charge for now. You can see it here."
    : null;

  const real = orders.filter((o) => o.status !== "cancelled" && o.status !== "returned");
  const week = [6, 5, 4, 3, 2, 1, 0].map((back) => {
    const from = start(back);
    const to = start(back - 1);
    const list = real.filter((o) => {
      const at = new Date(o.created_at).getTime();
      return at >= from && at < to;
    });
    return { name: back ? t(DAYS[new Date(from).getDay()]) : t("Today"), sum: list.reduce((n, o) => n + Number(o.total), 0), n: list.length };
  });
  const top = Math.max(1, ...week.map((d) => d.sum));
  const fresh = orders.filter((o) => bucketOf(o) === "new");
  const pack = orders.filter((o) => bucketOf(o) === "pack");
  const low = products.filter(isLow);
  const waiting = (chats ?? []).filter((c) => c.messages.at(-1) && c.messages.at(-1)!.sender_id !== user?.id);
  const next = [...fresh, ...pack].slice(0, 4);
  const photo = useItemPhotos(next);
  const tier = v?.loyalty_tier as keyof typeof VENDOR_TIER_LABEL | null | undefined;

  const todo: [IconName, number, string, () => void][] = [
    ["box", fresh.length, t("new orders"), () => router.navigate({ pathname: "/seller/orders", params: { f: "new" } })],
    ["truck", pack.length, t("orders to pack"), () => router.navigate({ pathname: "/seller/orders", params: { f: "pack" } })],
    ["tag", low.length, t("low or out of stock"), () => router.navigate({ pathname: "/seller/products", params: { f: "low" } })],
    ["chat", waiting.length, t("chats to answer"), () => router.push("/seller/messages")],
  ];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }} refreshControl={<RefreshControl refreshing={q.isRefetching} tintColor={C.white} onRefresh={() => void Promise.all([q.refetch(), month.refetch()])} />}>
        <Hero name={v?.store_name ?? ""} sub={v?.is_on_vacation ? t("On a break") : t("Open for orders")} unread={unread > 0} onAccount={() => router.navigate("/seller/menu")}>
          <T z={14} c="#e6daf0">{t("Orders in the last 7 days")}</T>
          <View style={[S.between, { gap: 10 }]}>
            <T w="x" z={32} c={C.white} style={S.flex} numberOfLines={1} adjustsFontSizeToFit>{rs(week.reduce((n, d) => n + d.sum, 0))}</T>
            <T w="s" z={14} c="#e6daf0">{t("{n} orders", { n: week.reduce((n, d) => n + d.n, 0) })}</T>
          </View>
          <View accessible accessibilityLabel={week.map((d) => `${d.name} ${rs(d.sum)}`).join(", ")} style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, height: 106, marginTop: 8 }}>
            {week.map((d, i) => (
              <View key={i} style={{ flex: 1, alignItems: "center", gap: 4 }}>
                <T z={11} c="#e6daf0" maxFontSizeMultiplier={1}>{d.sum ? (d.sum >= 1000 ? `${(d.sum / 1000).toFixed(1)}k` : Math.round(d.sum)) : ""}</T>
                <View style={{ width: "100%", height: Math.max(4, (d.sum / top) * 58), borderRadius: 8, backgroundColor: i === 6 ? "#ff9a76" : "#ffffff40" }} />
                <T z={11.5} w={i === 6 ? "b" : "r"} c={i === 6 ? C.white : "#e6daf0"} maxFontSizeMultiplier={1} numberOfLines={1}>{d.name}</T>
              </View>
            ))}
          </View>
        </Hero>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, paddingHorizontal: 16, marginTop: -30 }}>
          {todo.map(([icon, n, label, go]) => (
            <Pressable key={label} accessibilityRole="button" accessibilityLabel={`${n} ${label}`} onPress={go} style={[S.box, S.row, { flexBasis: "47%", flexGrow: 1, gap: 12, padding: 14 }]}>
              <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: n ? C.accTint : C.bg, alignItems: "center", justifyContent: "center" }}><Icon n={icon} s={21} c={n ? C.acc : C.mut} /></View>
              <View style={S.flex}>
                <T w="x" z={20} c={n ? C.ink : C.mut}>{n}</T>
                <T z={12.5} c={C.mut}>{label}</T>
              </View>
            </Pressable>
          ))}
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 10, gap: 10 }}>
          {v?.is_on_vacation ? <Note>{t("Your store is on a break, so customers can't order. Turn it off in Menu.")}</Note> : null}
        </View>

        <Section title={t("Manage your store")} />
        <View style={{ paddingHorizontal: 16 }}>
          <Parts list={PARTS} badge={{ "/seller/messages": waiting.length, "/seller/orders": fresh.length }} />
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 10, gap: 10 }}>
          {courier?.popupReady && !courier.connected ? (
            <Box style={{ paddingVertical: 6 }}><MenuRow first icon="truck" label={t("Connect your courier account")} sub={t("KMO has given you a password for it")} onPress={() => router.push("/seller/shipping")} /></Box>
          ) : null}
        </View>

        {remind ? (
          <View style={{ paddingHorizontal: 16, marginTop: 10 }}>
            <Box style={{ gap: 10 }}>
              <T w="b">{t("Delivery charges")}</T>
              <T c={C.mut}>{t(remind)}</T>
              <Btn kind="soft" icon="truck" label={t("See delivery charges")} onPress={() => { seen.mutate(); router.push("/seller/shipping"); }} />
            </Box>
          </View>
        ) : null}

        <Section title={t("This month")} />
        <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16 }}>
          <View style={{ flex: 1.7 }}><Stat label={t("Sales")} value={month.data ? rs(month.data.salesThisMonth) : "…"} /></View>
          <Stat label={t("Orders")} value={month.data ? String(month.data.ordersThisMonth) : "…"} />
          <Stat label={t("Pending")} value={month.data ? String(month.data.pendingOrders) : "…"} color={C.acc} />
        </View>

        <Section title={t("Do these first")} action={t("See all")} onPress={() => router.navigate("/seller/orders")} />
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          {q.isLoading ? <Loading /> : next.length ? (
            next.map((o) => {
              const tag = orderTag(o);
              const i = o.order_items[0];
              return (
                <OrderRow key={o.id} photo={photo(i)} small={o.order_number} name={t(buyer(o))} text={o.order_items.length > 1 ? t("{n} products", { n: o.order_items.length }) : `${i?.product_name ?? ""}${i && i.quantity > 1 ? ` × ${i.quantity}` : ""}`}
                  money={rs(o.total)} tag={t(tag.label)} kind={tag.kind} onPress={() => router.push({ pathname: "/seller/order/[id]", params: { id: o.id } })} />
              );
            })
          ) : (
            <T c={C.mut}>{t("Nothing waiting. Good work.")}</T>
          )}

          <Pressable accessibilityRole="button" onPress={() => router.push("/seller/report")} style={[S.box, S.row, { gap: 14, marginTop: 12 }]}>
            <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.warnTint, alignItems: "center", justifyContent: "center" }}><Icon n="star" s={24} c="#d99a1c" fill="#f0b23e" /></View>
            <View style={S.flex}>
              <T w="b">{tier ? t("{name} vendor", { name: t(VENDOR_TIER_LABEL[tier]) }) : t("Your KMO level")}</T>
              <T z={13} c={C.mut}>
                {(tier && settings?.vendor_tier_benefits?.[tier]) || t("Deliver on time, keep products in stock and avoid cancelling. KMO moves active stores up to Silver and Gold.")}
              </T>
              {perf ? <T z={13} c={C.mut} style={{ marginTop: 4 }}>{t("{a} delivered, {b} cancelled or returned", { a: perf.orders_delivered, b: perf.orders_cancelled + perf.orders_returned })}</T> : null}
              <T z={13} c={C.mut}>{t("Live products: {a} · Stores you referred: {b}", { a: perf?.active_products ?? 0, b: referred?.length ?? 0 })}</T>
            </View>
            <Icon n="fwd" s={18} c={C.mut} />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
