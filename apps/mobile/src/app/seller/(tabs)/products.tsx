import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { bulkArchiveProducts, bulkDeleteProductsPermanently, updateProduct } from "@kmo/shared/api";
import { productMatchesSearch } from "@kmo/shared/lib/product-search";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { isLow, useAllCategories, useDropshipIds, useMyProducts, useVendor, type MyProduct } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { Icon } from "@/ui/icon";
import { Btn, Empty, Failed, Field, Footer, Header, IconBtn, Link, Loading, Photo, T, Tag, tap } from "@/ui/kit";
import { Sheet, useToast } from "@/ui/overlay";
import { Choices, Option } from "@/ui/partner";

type Tab = "all" | "published" | "low" | "pending" | "draft" | "archived";
const TABS: [Tab, string][] = [["all", "All"], ["published", "Live"], ["low", "Low stock"], ["pending", "Being checked"], ["draft", "Hidden"], ["archived", "Removed"]];
const inTab = (p: MyProduct, tab: Tab) => (tab === "all" ? p.status !== "archived" : tab === "low" ? isLow(p) : p.status === tab);

export default function SellerProducts() {
  const { f } = useLocalSearchParams<{ f?: Tab }>();
  const { t } = useLang();
  const router = useRouter();
  const q = useMyProducts();
  const ds = useDropshipIds();
  const [tab, setTab] = useState<Tab>(f ?? "all");
  const [text, setText] = useState("");
  useEffect(() => {
    if (f) setTab(f);
  }, [f]);

  const cats = useAllCategories().data ?? [];
  const [cat, setCat] = useState("");
  const [sheet, setSheet] = useState<"cat" | "remove" | null>(null);
  const [sel, setSel] = useState<Set<string> | null>(null); // null: not picking
  const toast = useToast();
  const qc = useQueryClient();

  const all = q.data ?? [];
  const mainOf = (id: string | null) => cats.find((c) => c.id === id)?.parent_id ?? id;
  // only the categories this store has products in, each main one followed by its own
  const used = new Set(all.flatMap((p) => (p.category_id ? [p.category_id, mainOf(p.category_id)!] : [])));
  const usedCats = cats.filter((c) => !c.parent_id && used.has(c.id)).flatMap((m) => [m, ...cats.filter((c) => c.parent_id === m.id && used.has(c.id))]);
  const word = text.trim().toLowerCase();
  const list = all.filter((p) => (word ? productMatchesSearch(p, word) : inTab(p, tab)) && (!cat || p.category_id === cat || mainOf(p.category_id) === cat));
  const chosen = list.filter((p) => sel?.has(p.id));
  const forGood = chosen.length > 0 && chosen.every((p) => p.status === "archived");
  const remove = useMutation({
    mutationFn: () => (forGood ? bulkDeleteProductsPermanently : bulkArchiveProducts)(supabase, chosen.map((p) => p.id)),
    onSuccess: async () => {
      setSheet(null);
      setSel(null);
      await qc.invalidateQueries({ queryKey: ["my-products"] });
      toast(t("Products removed"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header back={false} title={t("Products")} right={<IconBtn icon="upload" label={t("Upload many products")} onPress={() => router.push("/seller/upload")} />} />
      <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 10 }}>
        <Field placeholder={t("Search your products")} value={text} onChangeText={setText} autoCorrect={false} returnKeyType="search" style={{ backgroundColor: C.white }} />
        {word ? null : <Choices list={TABS.map(([v, label]) => ({ v, label: t(label), n: all.filter((p) => inTab(p, v)).length }))} value={tab} onPick={(v) => { setTab(v); if (sel) setSel(new Set()); }} />}
        <View style={S.between}>
          <Link label={cat ? (cats.find((c) => c.id === cat)?.name ?? "") : t("All categories")} onPress={() => setSheet("cat")} />
          <View style={[S.row, { gap: 16 }]}>
            {sel && list.length ? <Link label={t("Select all")} onPress={() => setSel(new Set(list.map((p) => p.id)))} /> : null}
            {list.length || sel ? <Link label={sel ? t("Cancel") : t("Select")} onPress={() => setSel(sel ? null : new Set())} /> : null}
          </View>
        </View>
      </View>
      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        extraData={sel}
        initialNumToRender={8}
        contentContainerStyle={{ padding: 16, paddingTop: 2, gap: 10, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} tintColor={C.pri} onRefresh={() => void q.refetch()} />}
        ListEmptyComponent={
          q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : (
            <Empty title={t("No products here")} text={all.length ? undefined : t("Add your first product. KMO checks it, then it goes live.")} action={all.length ? undefined : t("Add product")} onPress={() => router.push({ pathname: "/seller/product/[id]", params: { id: "new" } })} />
          )
        }
        renderItem={({ item }) => <Row p={item} ds={!!ds?.has(item.id)} sel={sel?.has(item.id)} onSel={sel ? () => toggle(item.id) : undefined} />}
      />
      {chosen.length ? <Footer tabs><Btn kind="danger" icon="trash" label={t("Remove {n}", { n: chosen.length })} onPress={() => setSheet("remove")} style={{ flex: 1 }} /></Footer> : null}
      <Sheet open={sheet === "cat"} onClose={() => setSheet(null)} title={t("Category")}>
        <View>
          <Option first on={!cat} label={t("All categories")} onPress={() => { setCat(""); setSheet(null); }} />
          {usedCats.map((c) => <Option key={c.id} on={c.id === cat} label={c.name} text={c.parent_id ? cats.find((x) => x.id === c.parent_id)?.name : undefined} onPress={() => { setCat(c.id); setSheet(null); }} />)}
        </View>
      </Sheet>
      <Sheet open={sheet === "remove"} onClose={() => setSheet(null)} title={forGood ? t("Delete {n} products for good?", { n: chosen.length }) : t("Remove {n} products?", { n: chosen.length })}>
        <T c={C.mut}>{forGood ? t("The products, their photos and options will be gone. You can't undo this.") : t("Customers won't see them any more. You can find them under Removed.")}</T>
        <Btn kind="danger" label={t("Yes, remove")} busy={remove.isPending} onPress={() => remove.mutate()} />
        <Btn kind="soft" label={t("Go back")} onPress={() => setSheet(null)} />
      </Sheet>
    </View>
  );
}

function Row({ p, ds, sel, onSel }: { p: MyProduct; ds: boolean; sel?: boolean; onSel?: () => void }) {
  const { t } = useLang();
  const router = useRouter();
  const photo = p.product_images.slice().sort((a, b) => a.sort_order - b.sort_order)[0]?.url;
  const left = p.stock_quantity;
  const [kind, label] =
    p.status === "pending" ? (["warning", "Being checked"] as const)
    : p.status === "draft" ? (["neutral", "Hidden"] as const)
    : p.status === "archived" ? (["danger", "Removed"] as const)
    : left !== null && left <= 0 ? (["danger", "Out of stock"] as const)
    : isLow(p) ? (["warning", "Low stock"] as const)
    : (["success", "Live"] as const);
  return (
    <View style={[S.box, { padding: 12, gap: 10, borderWidth: 1.5, borderColor: sel ? C.pri : C.white }]}>
      <Pressable accessibilityRole={onSel ? "checkbox" : "button"} accessibilityState={onSel ? { checked: !!sel } : undefined} accessibilityLabel={onSel ? p.name : `${t("Edit")} ${p.name}`} onPress={() => onSel ? onSel() : router.push({ pathname: "/seller/product/[id]", params: { id: p.id } })} style={({ pressed }) => [S.row, { gap: 12, opacity: pressed ? 0.6 : 1 }]}>
        <Photo url={photo} width={200} style={{ width: 78, height: 78, borderRadius: 18 }} />
        <View style={[S.flex, { gap: 3 }]}>
          <T w="s" numberOfLines={2}>{p.name}</T>
          <View style={[S.row, { gap: 8 }]}>
            <T w="x" c={C.pri}>{rs(p.price)}</T>
            {p.compare_at_price && p.compare_at_price > p.price ? <T z={13} c={C.mut} style={{ textDecorationLine: "line-through" }}>{rs(p.compare_at_price)}</T> : null}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Tag label={t(label)} kind={kind} />
            {ds ? <Tag label={t("Dropship")} /> : null}
          </View>
        </View>
        {onSel ? (
          <View key={sel ? "on" : "off"} style={{ width: 26, height: 26, borderRadius: 9, borderWidth: 2, borderColor: sel ? C.pri : "#b9adc4", backgroundColor: sel ? C.pri : C.white, alignItems: "center", justifyContent: "center" }}>{sel ? <Icon n="check" s={16} c={C.white} w={2.8} /> : null}</View>
        ) : <Icon n="edit" s={19} c={C.mut} />}
      </Pressable>
      {p.status === "archived" || onSel ? null : p.product_variants.length ? (
        <T z={13} c={C.mut}>{left === null ? t("{n} options", { n: p.product_variants.length }) : t("{n} options, {left} in stock", { n: p.product_variants.length, left })}</T>
      ) : left === null ? (
        <T z={13} c={C.mut}>{t("Stock is not counted")}</T>
      ) : (
        <Stock p={p} left={left} />
      )}
    </View>
  );
}

/** Plus and minus for the stock. Several quick taps are saved as one change. */
function Stock({ p, left }: { p: MyProduct; left: number }) {
  const { t } = useLang();
  const qc = useQueryClient();
  const toast = useToast();
  const { data: v } = useVendor();
  const [n, setN] = useState(left);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => setN(left), [left]);
  const key = ["my-products", v?.id];
  const save = useMutation({
    mutationFn: (to: number) => updateProduct(supabase, p.id, { stock_quantity: to }),
    onSuccess: (_, to) => {
      qc.setQueryData<MyProduct[]>(key, (old) => old?.map((x) => (x.id === p.id ? { ...x, stock_quantity: to } : x)));
      toast(t("Stock saved"));
    },
    onError: (e) => {
      setN(left);
      toast(t(friendlyError(e)));
    },
  });
  const change = (to: number) => {
    tap();
    setN(to);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save.mutate(to), 900);
  };
  const b = (icon: "minus" | "plus", to: number) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${t(icon === "plus" ? "One more" : "One less")}, ${p.name}`} disabled={to < 0 || save.isPending} onPress={() => change(to)} style={{ width: 46, height: 44, alignItems: "center", justifyContent: "center", opacity: to < 0 ? 0.3 : 1 }}>
      <Icon n={icon} s={17} c={C.ink} w={2.2} />
    </Pressable>
  );
  return (
    <View style={[S.between, { borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }]}>
      <T z={14} c={C.mut}>{t("In stock")}</T>
      <View style={[S.row, { borderRadius: 22, backgroundColor: C.bg }]}>
        {b("minus", n - 1)}
        <T w="b" z={17} center style={{ minWidth: 40 }}>{n}</T>
        {b("plus", n + 1)}
      </View>
    </View>
  );
}
