import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, type Href } from "expo-router";
import { Pressable, View } from "react-native";
import { listMyNotifications, markAllNotificationsRead, markNotificationRead } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { useLang } from "@/lib/i18n";
import { useArea } from "@/lib/area";
import { useOpenLink } from "@/lib/shop";
import { supabase } from "@/lib/supabase";
import { C, dayTime, S } from "@/lib/theme";
import { Empty, Failed, Link, Loading, Page, T } from "@/ui/kit";
import { NeedLogin } from "@/ui/need-login";

const SELLER: Record<string, Href> = { orders: "/seller/orders", products: "/seller/products", payments: "/seller/money", messages: "/seller/messages", reviews: "/seller/reviews", shipping: "/seller/shipping", settings: "/seller/store", coupons: "/seller/coupons" };
const DS: Record<string, Href> = { products: "/ds/products", orders: "/ds/orders", wallet: "/ds/wallet", profile: "/ds/details", account: "/messages" };

export default function Notifications() {
  const { t } = useLang();
  return (
    <NeedLogin title={t("Notifications")} text={t("News about your orders shows here.")}>
      <List />
    </NeedLogin>
  );
}

function List() {
  const { t } = useLang();
  const { user } = useAuth();
  const qc = useQueryClient();
  const shop = useOpenLink();
  const router = useRouter();
  const area = useArea()?.area;
  const open = (link: string | null) => {
    const p = link?.split("/")[1] ?? "";
    // "/products/<id>": a new product to sell
    const id = link?.split("/")[2];
    if (area === "ds" && p === "products" && id) return router.push({ pathname: "/ds/product/[id]", params: { id } });
    const to = area === "seller" ? SELLER[p] : area === "ds" ? DS[p] : undefined;
    if (to) router.push(to);
    else if (area === "shop") shop(link);
  };
  const q = useQuery({ queryKey: ["notifications", "list", user?.id], queryFn: () => listMyNotifications(supabase, 50) });
  const read = useMutation({
    mutationFn: (id: string | null) => (id ? markNotificationRead(supabase, id) : markAllNotificationsRead(supabase)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const list = q.data ?? [];
  return (
    <Page title={t("Notifications")} onRefresh={() => q.refetch()}>
      {list.some((n) => !n.read_at) ? <View style={{ alignItems: "flex-end" }}><Link label={t("Mark all as read")} onPress={() => read.mutate(null)} /></View> : null}
      {q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : !list.length ? <Empty title={t("No notifications yet")} /> : (
        list.map((n) => (
          <Pressable
            key={n.id}
            accessibilityRole="button"
            onPress={() => { if (!n.read_at) read.mutate(n.id); open(n.link); }}
            style={[S.box, { flexDirection: "row", gap: 12, backgroundColor: n.read_at ? C.white : C.tint2 }]}
          >
            <View style={{ width: 9, height: 9, borderRadius: 5, marginTop: 7, backgroundColor: n.read_at ? "transparent" : C.acc }} />
            <View style={S.flex}>
              <T w="b">{n.title}</T>
              {n.body ? <T z={14} c={C.mut}>{n.body}</T> : null}
              <T z={12} c={C.mut} style={{ marginTop: 3 }}>{dayTime(n.created_at)}</T>
            </View>
          </Pressable>
        ))
      )}
    </Page>
  );
}
