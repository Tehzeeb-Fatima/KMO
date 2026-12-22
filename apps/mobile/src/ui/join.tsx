import { useRouter } from "expo-router";
import { useLang } from "@/lib/i18n";
import { Box, MenuRow, T } from "./kit";

/** Ways to earn with KMO. Someone with a shopping account can become a
 *  dropshipper with it; a store always has its own login. */
export function Join({ member }: { member?: boolean }) {
  const { t } = useLang();
  const router = useRouter();
  return (
    <Box style={{ paddingTop: 14, paddingBottom: 6 }}>
      <T w="b">{t("Earn with KMO")}</T>
      <MenuRow first icon="store" label={t("Join as a vendor")} sub={member ? t("Open your own store. It needs a different email.") : t("Open your store and sell your own products")}
        onPress={() => router.push({ pathname: "/signup", params: { as: "seller" } })} />
      <MenuRow icon="share" label={t("Join as a dropshipper")} sub={t("No stock needed. Sell KMO products at your own price")}
        onPress={() => (member ? router.push("/ds") : router.push({ pathname: "/signup", params: { as: "ds" } }))} />
    </Box>
  );
}
