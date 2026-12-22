import { useRouter } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { useLang } from "@/lib/i18n";
import { useMainCategories } from "@/lib/shop";
import { C, S } from "@/lib/theme";
import { CatPhoto } from "@/ui/cat-photo";
import { Fade } from "@/ui/fade";
import { Icon } from "@/ui/icon";
import { Failed, Header, IconBtn, Loading, T } from "@/ui/kit";

type Cat = ReturnType<typeof useMainCategories>["main"][number];

function Tile({ c, h, big }: { c: Cat; h: number; big?: boolean }) {
  const router = useRouter();
  const { t } = useLang();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(c.name)}
      onPress={() => router.push({ pathname: "/list", params: { cat: c.slug } })}
      style={({ pressed }) => ({ height: h, borderRadius: 24, overflow: "hidden", backgroundColor: "#e9e2ee", opacity: pressed ? 0.88 : 1 })}
    >
      <CatPhoto slug={c.slug} imageUrl={c.image_url} />
      <Fade color="#24102f" strength={0.86} style={{ left: 0, right: 0, bottom: 0, height: h * 0.6 }} />
      <T w={big ? "x" : "b"} z={big ? 23 : 17} c={C.white} style={{ position: "absolute", left: big ? 18 : 14, right: 12, bottom: big ? 15 : 11 }}>{t(c.name)}</T>
    </Pressable>
  );
}

export default function Categories() {
  const router = useRouter();
  const { t } = useLang();
  const { main, isLoading, refetch } = useMainCategories();
  const first = main.find((c) => c.slug === "womens-fashion") ?? main[0];
  const rest = main.filter((c) => c !== first);
  const left = rest.filter((_, i) => i % 2 === 0);
  const right = rest.filter((_, i) => i % 2 === 1);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header back={false} title={t("Categories")} right={<IconBtn icon="search" label={t("Search products")} solid onPress={() => router.push("/search")} />} />
      {isLoading ? (
        <Loading />
      ) : !first ? (
        <Failed onRetry={() => void refetch()} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 6, paddingBottom: 28, gap: 10 }}>
          <Tile c={first} h={184} big />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={[S.flex, { gap: 10 }]}>{left.map((c, i) => <Tile key={c.id} c={c} h={i % 2 ? 158 : 212} />)}</View>
            <View style={[S.flex, { gap: 10 }]}>{right.map((c, i) => <Tile key={c.id} c={c} h={i % 2 ? 212 : 158} />)}</View>
          </View>
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/list", params: { sale: "1" } })} style={[S.row, { height: 78, borderRadius: 24, backgroundColor: C.acc, paddingHorizontal: 20, gap: 12 }]}>
            <T w="x" z={20} c={C.white} style={S.flex}>{t("On sale")}</T>
            <Icon n="fwd" c={C.white} />
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}
