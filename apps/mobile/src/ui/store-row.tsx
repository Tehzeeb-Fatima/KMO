import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { SITE } from "@/lib/catalog";
import { useLang } from "@/lib/i18n";
import { C, S } from "@/lib/theme";
import { Icon } from "./icon";
import { Photo, T } from "./kit";

export function StoreRow({ v }: { v: { slug: string; store_name: string; logo_url: string | null; description?: string | null; area?: string | null } }) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: "/store/[slug]", params: { slug: v.slug } })}
      style={({ pressed }) => [S.row, S.box, { gap: 13, padding: 12, opacity: pressed ? 0.75 : 1 }]}
    >
      {v.logo_url ? (
        <Photo url={v.logo_url} width={160} style={{ width: 58, height: 58, borderRadius: 18 }} />
      ) : (
        <View style={{ width: 58, height: 58, borderRadius: 18, backgroundColor: C.pri, alignItems: "center", justifyContent: "center" }}>
          <T w="x" z={22} c={C.white}>{v.store_name[0]}</T>
        </View>
      )}
      <View style={S.flex}>
        <T w="b" numberOfLines={1}>{v.store_name}</T>
        <T z={13} c={C.mut} numberOfLines={2}>{v.description?.trim().split("\n")[0] || v.area || "Karachi"}</T>
      </View>
      <Icon n="fwd" s={18} c={C.mut} />
    </Pressable>
  );
}

// the shops chosen for the home page, in the same order as the website
const FEATURED = ["smart gadgets world", "bloomingcrafter", "zoro by h&a", "hamari mitti", "accessories next", "hs supply", "zayam store", "stop & shop", "mitti mart"];

export function featuredFirst<V extends { store_name: string }>(list: V[]): V[] {
  const rank = (v: V) => {
    const i = FEATURED.findIndex((n) => v.store_name.trim().toLowerCase().startsWith(n));
    return i < 0 ? FEATURED.length : i;
  };
  return [...list].sort((a, b) => rank(a) - rank(b));
}

/** A store with its banner, as on the website. Stores without a banner get KMO's. */
export function StoreCard({ v, width }: { v: { slug: string; store_name: string; logo_url: string | null; cover_url: string | null; description?: string | null; area?: string | null }; width?: number }) {
  const router = useRouter();
  const { t } = useLang();
  const cover = v.cover_url || "/banners/kmo-default.jpg";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={v.store_name}
      onPress={() => router.push({ pathname: "/store/[slug]", params: { slug: v.slug } })}
      style={({ pressed }) => ({ width, backgroundColor: C.white, borderRadius: 22, overflow: "hidden", opacity: pressed ? 0.8 : 1 })}
    >
      <Photo url={cover.startsWith("/") ? SITE + cover : cover} width={800} style={{ width: "100%", aspectRatio: 4 }} />
      <View style={[S.row, { gap: 11, padding: 12 }]}>
        {v.logo_url ? (
          <Photo url={v.logo_url} width={160} style={{ width: 46, height: 46, borderRadius: 14 }} />
        ) : (
          <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: C.pri, alignItems: "center", justifyContent: "center" }}>
            <T w="x" z={19} c={C.white}>{v.store_name[0]}</T>
          </View>
        )}
        <View style={S.flex}>
          <T w="b" numberOfLines={1}>{v.store_name}</T>
          <T z={13} c={C.mut} numberOfLines={1}>{v.description?.trim().split("\n")[0] || v.area || t("Karachi")}</T>
        </View>
        <Icon n="fwd" s={18} c={C.mut} />
      </View>
    </Pressable>
  );
}
