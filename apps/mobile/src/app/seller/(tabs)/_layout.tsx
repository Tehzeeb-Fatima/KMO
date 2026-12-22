import { Tabs } from "expo-router/js-tabs";
import { bucketOf, useVendorOrders } from "@/lib/seller";
import { TabBar, type TabDef } from "@/ui/partner";

export default function SellerTabs() {
  const fresh = (useVendorOrders().data ?? []).filter((o) => bucketOf(o) === "new").length;
  const tabs: TabDef[] = [
    { name: "index", icon: "home", label: "Home" },
    { name: "orders", icon: "box", label: "Orders", badge: fresh },
    { name: "add", icon: "plus", label: "Add product", go: { pathname: "/seller/product/[id]", params: { id: "new" } } },
    { name: "products", icon: "tag", label: "Products" },
    { name: "menu", also: "money", icon: "grid", label: "Menu" },
  ];
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar tabs={tabs} {...p} />}>
      {["index", "orders", "products", "menu", "money"].map((n) => <Tabs.Screen key={n} name={n} />)}
    </Tabs>
  );
}
