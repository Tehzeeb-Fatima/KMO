import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter, type Href } from "expo-router";
import { View } from "react-native";
import { updateMyVendor } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { useVendor } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, S } from "@/lib/theme";
import type { IconName } from "@/ui/icon";
import { Box, MenuRow, Page, Photo, T } from "@/ui/kit";
import { useToast } from "@/ui/overlay";
import { LanguageRow, LogoutBtn, Toggle } from "@/ui/partner";

const ROWS: [IconName, string, string, Href][][] = [
  [
    ["box", "Orders", "New orders, packing and courier", "/seller/orders"],
    ["tag", "Products", "Add, change and remove", "/seller/products"],
    ["upload", "Upload many products", "From an Excel or Google Sheets file", "/seller/upload"],
    ["gift", "Coupons", "Give your customers a discount", "/seller/coupons"],
  ],
  [
    ["wallet", "Payments", "Your money, withdrawals and commission", "/seller/money"],
    ["chart", "Sales report", "Month by month", "/seller/report"],
  ],
  [
    ["chat", "Messages", "Customers and KMO", "/seller/messages"],
    ["star", "Reviews and questions", "Read and reply", "/seller/reviews"],
    ["bell", "Notifications", "News about your orders", "/notifications"],
  ],
  [
    ["store", "Store settings", "Name, logo, timings and policies", "/seller/store"],
    ["truck", "Delivery and courier", "Charges and your courier", "/seller/shipping"],
    ["user", "My profile", "Name, phone and password", "/profile"],
    ["help", "Help", "Call or message KMO", "/help"],
  ],
];

export default function SellerMenu() {
  const { t } = useLang();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: v } = useVendor();
  const rest = useMutation({
    mutationFn: (on: boolean) => updateMyVendor(supabase, v!.id, { is_on_vacation: on }),
    onSuccess: (row) => {
      qc.setQueryData(["my-vendor", user?.id], row);
      toast(row.is_on_vacation ? t("Your store is on a break") : t("Your store is open again"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  return (
    <Page title={t("Menu")} back={false}>
      <Box style={[S.row, { gap: 14 }]}>
        {v?.logo_url ? (
          <Photo url={v.logo_url} width={160} style={{ width: 60, height: 60, borderRadius: 30 }} />
        ) : (
          <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: C.pri, alignItems: "center", justifyContent: "center" }}><T w="x" z={24} c={C.white}>{(v?.store_name.trim()[0] ?? "K").toUpperCase()}</T></View>
        )}
        <View style={S.flex}>
          <T w="x" z={20} numberOfLines={2}>{v?.store_name}</T>
          <T z={13} c={C.mut} numberOfLines={1}>{user?.email}</T>
        </View>
      </Box>
      <Box>
        <Toggle on={!!v?.is_on_vacation} disabled={rest.isPending} set={(on) => rest.mutate(on)} label={t("Take a break")} text={t("Customers can see your products but can't order")} />
      </Box>
      {ROWS.map((g, i) => (
        <Box key={i} style={{ paddingVertical: 6 }}>
          {g.map(([icon, label, sub, to], n) => <MenuRow key={label} first={!n} icon={icon} label={t(label)} sub={t(sub)} onPress={() => router.push(to)} />)}
        </Box>
      ))}
      <LanguageRow />
      <LogoutBtn />
    </Page>
  );
}
