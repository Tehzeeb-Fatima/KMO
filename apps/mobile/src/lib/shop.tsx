import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
  addToCart,
  addToWishlist,
  listCartItems,
  listWishlist,
  removeFromWishlist,
  toPricingPromotions,
  type CartItemWithProduct,
} from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { mainCategories } from "@kmo/shared/lib/category-tree";
import { tap } from "@/ui/kit";
import { useToast } from "@/ui/overlay";
import { promotions, settings, shopCategories } from "./catalog";
import { friendlyError } from "./friendly-error";
import { useLang } from "./i18n";
import { ensureCustomerId, supabase } from "./supabase";
import { track } from "./track";

export const useCategories = () => useQuery({ queryKey: ["shop-categories"], queryFn: shopCategories });
export const useSettings = () => useQuery({ queryKey: ["platform-settings"], queryFn: settings });
/** Admin's own words on sale items ("Winter Sale"), while product discounts are on. */
export const useSaleTag = () => {
  const s = useSettings().data;
  return (s?.product_discounts_enabled && s.sale_tag_text?.trim()) || null;
};

export function useMainCategories() {
  const q = useCategories();
  return { ...q, main: mainCategories(q.data ?? []) };
}

/** Live offers, in the shape the shared price rules need. */
export function usePricing() {
  const { data } = useQuery({ queryKey: ["promotions"], queryFn: promotions });
  return toPricingPromotions(data ?? []);
}

export const linePrice = (i: CartItemWithProduct) => Number(i.product_variants?.price_override ?? i.products.price);

export function useCart() {
  const { user } = useAuth();
  return useQuery({ queryKey: ["cart", user?.id], queryFn: () => listCartItems(supabase), enabled: !!user });
}

/** The photo of the exact colour in the cart, by variant id. */
export function useCartPhotos(items: CartItemWithProduct[]) {
  const ids = [...new Set(items.flatMap((i) => (i.variant_id ? [i.variant_id] : [])))].sort();
  return useQuery({
    queryKey: ["cart-photos", ids.join()],
    queryFn: async () => {
      const { data, error } = await supabase.from("product_images").select("variant_id, url").in("variant_id", ids).order("sort_order", { ascending: false });
      if (error) throw error;
      return Object.fromEntries(data.map((i) => [i.variant_id, i.url])) as Record<string, string>;
    },
    enabled: ids.length > 0,
    staleTime: 60 * 60_000,
    placeholderData: (old) => old,
  }).data;
}

export function useCartCount(): number {
  return (useCart().data ?? []).reduce((n, i) => n + i.quantity, 0);
}

export function useAddToCart() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async (v: { productId: string; variantId: string | null; qty: number }) =>
      addToCart(supabase, await ensureCustomerId(user), v.productId, v.variantId, v.qty),
    onSuccess: (_, v) => {
      tap();
      void track("add_to_cart", v.productId);
      return qc.invalidateQueries({ queryKey: ["cart"] });
    },
    onError: (e) => toast(friendlyError(e)),
  });
}

export function useSaved() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const { t } = useLang();
  const list = useQuery({ queryKey: ["wishlist", user?.id], queryFn: () => listWishlist(supabase), enabled: !!user });
  const has = (id: string) => !!list.data?.some((w) => w.product_id === id);
  const toggle = useMutation({
    mutationFn: async (id: string) => {
      const was = has(id);
      const customer = await ensureCustomerId(user);
      if (was) await removeFromWishlist(supabase, customer, id);
      else await addToWishlist(supabase, customer, id);
      return !was;
    },
    onSuccess: (on) => {
      tap();
      toast(on ? t("Saved") : t("Removed from saved"));
      return qc.invalidateQueries({ queryKey: ["wishlist"] });
    },
    onError: (e) => toast(friendlyError(e)),
  });
  return { list, has, toggle };
}

/** Takes a link from the website (a banner, a notification) to the matching screen. */
export function useOpenLink() {
  const router = useRouter();
  const { data: cats } = useCategories();
  return (link: string | null | undefined): boolean => {
    if (!link) return false;
    const path = link.replace(/^https?:\/\/(www\.)?karachimartonline\.com/i, "");
    if (!path.startsWith("/")) return false;
    const [clean, search = ""] = path.split("?");
    const q = Object.fromEntries(
      search.split("&").filter(Boolean).map((p) => {
        const [k, v = ""] = p.split("=");
        return [k, decodeURIComponent(v.replace(/\+/g, " "))];
      }),
    );
    const [, a, b] = clean.split("/");
    if (a === "product" && b) router.push({ pathname: "/product/[slug]", params: { slug: b, ...(q.colour ? { colour: q.colour } : {}) } });
    else if (a === "store" && b) router.push({ pathname: "/store/[slug]", params: { slug: b } });
    else if (a === "category" && b) router.push({ pathname: "/list", params: { cat: b } });
    else if (a === "search") {
      const cat = cats?.find((c) => c.id === q.category)?.slug;
      if (q.q) router.push({ pathname: "/search", params: { q: q.q } });
      else router.push({ pathname: "/list", params: q.promo ? { promo: q.promo } : q.sale === "1" ? { sale: "1" } : cat ? { cat } : {} });
    } else if (a === "vendors") router.push("/vendors");
    else if (a === "account" && b === "messages") router.push("/messages");
    else if (a === "account" && b === "points") router.push("/points");
    else if (a === "account" && b === "addresses") router.push("/addresses");
    else if (a === "account" && b === "following") router.push("/following");
    else if (a === "account" && b === "wishlist") router.push("/saved");
    else if (a === "account" && b === "orders") router.push("/orders");
    else if (a === "cart") router.push("/cart");
    else return false;
    return true;
  };
}

const DRAFT = "kmo-checkout-address";
export interface AddressDraft { fullName: string; phone: string; addressLine: string; area: string; city: string }
/** An address typed by a guest, kept while they sign in to their existing account. */
export const addressDraft = {
  save: (d: AddressDraft) => AsyncStorage.setItem(DRAFT, JSON.stringify(d)).catch(() => {}),
  take: async (): Promise<AddressDraft | null> => {
    try {
      const s = await AsyncStorage.getItem(DRAFT);
      if (!s) return null;
      await AsyncStorage.removeItem(DRAFT);
      return JSON.parse(s) as AddressDraft;
    } catch {
      return null;
    }
  },
};
