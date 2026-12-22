import AsyncStorage from "@react-native-async-storage/async-storage";
import { Redirect, useRouter } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useEffect } from "react";
import { View } from "react-native";
import { HOME, useArea } from "@/lib/area";
import { useAuth } from "@kmo/shared/auth";
import { useLang } from "@/lib/i18n";
import { useCartCount, useSettings } from "@/lib/shop";
import { Empty } from "@/ui/kit";
import { C } from "@/lib/theme";
import { TabBar, type TabDef } from "@/ui/partner";

const TABS: TabDef[] = [
  { name: "index", icon: "home", label: "Home" },
  { name: "categories", icon: "grid", label: "Categories" },
  { name: "cart", icon: "cart", label: "Cart" },
  { name: "orders", icon: "box", label: "Orders" },
  { name: "account", icon: "user", label: "Account" },
];

export default function TabsLayout() {
  const router = useRouter();
  const here = useArea();
  const count = useCartCount();
  const { t } = useLang();
  const { user, profile } = useAuth();
  const closed = useSettings().data?.maintenance_mode === true && profile?.role !== "admin";
  // The welcome screen shows once, the first time the app is opened.
  useEffect(() => {
    AsyncStorage.getItem("kmo_welcomed").then((v) => {
      if (!v) router.push("/welcome");
    }, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!here) return null;
  if (here.area !== "shop") return <Redirect href={HOME[here.area]} />;
  // Admin > Settings > maintenance: the shop closes here too; stores and dropshippers can still log in
  if (closed)
    return (
      <View style={{ flex: 1, justifyContent: "center", backgroundColor: C.bg }}>
        <Empty title={t("We'll be back soon")} text={t("KMO is closed for a short while for repairs. Please open the app again later.")} action={user && !user.is_anonymous ? undefined : t("Log in")} onPress={() => router.push("/login")} />
      </View>
    );
  const tabs = TABS.map((d) => (d.name === "cart" ? { ...d, badge: count } : d));
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar tabs={tabs} {...p} />}>
      {TABS.map((d) => <Tabs.Screen key={d.name} name={d.name} />)}
    </Tabs>
  );
}
