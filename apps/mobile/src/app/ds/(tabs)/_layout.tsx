import { Tabs } from "expo-router/js-tabs";
import { useDraft } from "@/lib/draft-order";
import { TabBar, type TabDef } from "@/ui/partner";

export default function DsTabs() {
  const draft = useDraft().length;
  const tabs: TabDef[] = [
    { name: "index", icon: "home", label: "Home" },
    { name: "products", icon: "tag", label: "Products" },
    { name: "new", icon: "plus", label: "New order", badge: draft, go: "/ds/new" },
    { name: "orders", icon: "box", label: "Orders" },
    { name: "wallet", icon: "wallet", label: "Wallet" },
  ];
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar tabs={tabs} {...p} />}>
      {tabs.filter((d) => !d.go).map((d) => <Tabs.Screen key={d.name} name={d.name} />)}
    </Tabs>
  );
}
