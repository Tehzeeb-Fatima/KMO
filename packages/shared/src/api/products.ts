import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types";
import { nonEmptyCategories } from "../lib/category-tree";
import { parseCsv, toCsv } from "../lib/csv";
import { cleanProductText, formatProductTitle } from "../lib/product-title";
import { designName, diversify, familyKey } from "../lib/product-family";
import { mainImageUrl } from "../lib/product-image";
import { rankBySearch, searchTiers } from "../lib/search-rank";
import { colourInSearch, listingCards } from "../lib/variant-options";
import { suggestCategories } from "../lib/category-suggest";
import { fileExt, removeMedia, uploadMedia } from "./media";

type Client = SupabaseClient<Database>;
type ProductRow = Database["public"]["Tables"]["products"]["Row"];
type ProductInsert = Database["public"]["Tables"]["products"]["Insert"];
type ProductUpdate = Database["public"]["Tables"]["products"]["Update"];
type ProductImageRow = Database["public"]["Tables"]["product_images"]["Row"];
type ProductVariantRow = Database["public"]["Tables"]["product_variants"]["Row"];
type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];

export interface ProductWithMedia extends ProductRow {
  product_images: ProductImageRow[];
  product_variants: ProductVariantRow[];
  vendors: { id: string; store_name: string; slug: string; owner_id: string } | null;
}

// Every product column except search_vector (a search index the app never
// reads, about a third of each row) — named, so it isn't sent on every read.
const PRODUCT_COLUMNS =
  "id, vendor_id, category_id, name, slug, description, description_ur, price, compare_at_price, sku, " +
  "stock_quantity, status, created_at, brand, tags, weight_grams, low_stock_threshold, seo_title, " +
  "seo_description, has_360_view, video_url, category_reviewed_id, paused_sale_price, sold_badge, " +
  "admin_rating, admin_rating_count, review_count, review_sum";

const PRODUCT_WITH_MEDIA_SELECT =
  `${PRODUCT_COLUMNS}, product_images(*), product_variants(*), vendors(id, store_name, slug, owner_id)`;

// Storefront lists (cards, grids, sliders) need far less: no descriptions or
// SEO text, which only the product's own page shows. Keeps database egress low.
const PRODUCT_CARD_SELECT =
  "id, vendor_id, category_id, name, slug, price, compare_at_price, sku, stock_quantity, status, created_at, " +
  "brand, tags, has_360_view, sold_badge, admin_rating, admin_rating_count, review_count, review_sum, " +
  "vendors(id, store_name, slug, owner_id), product_images(id, url, sort_order, variant_id), product_variants(*)";
/** The same without photos and options: a product with 100 designs has a lot of both. */
const PRODUCT_CARD_BASE = PRODUCT_CARD_SELECT.slice(0, PRODUCT_CARD_SELECT.indexOf(", product_images("));

/** Vendor's own products (any status), for the Products list dashboard page.
 *
 *  Scoped two ways on purpose. `products` also carries a public-select policy
 *  for published rows, and Postgres ORs permissive RLS policies together — so
 *  RLS alone would happily return other vendors' live products here. The
 *  `vendors!inner(owner_id)` join pins the result set to stores the caller
 *  actually owns, which no caller can accidentally widen by passing someone
 *  else's vendorId. */
export async function listMyProducts(
  supabase: Client,
  vendorId: string,
): Promise<
  (ProductRow & {
    product_images: ProductImageRow[];
    product_variants: ProductVariantRow[];
  })[]
> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("products")
    .select(
      "*, product_images(*), product_variants(*), vendors!inner(owner_id)",
    )
    .eq("vendor_id", vendorId)
    .eq("vendors.owner_id", user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as unknown as (ProductRow & {
    product_images: ProductImageRow[];
    product_variants: ProductVariantRow[];
  })[];
}

export async function getProductById(
  supabase: Client,
  id: string,
): Promise<ProductWithMedia | null> {
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_WITH_MEDIA_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as ProductWithMedia | null;
}

/** Storefront product pages route on the readable slug, not the id. */
export async function getProductBySlug(
  supabase: Client,
  slug: string,
): Promise<ProductWithMedia | null> {
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_WITH_MEDIA_SELECT)
    .eq("slug", slug)
    // Options in the order the vendor added them, not in random row order.
    .order("created_at", { referencedTable: "product_variants", ascending: true })
    .maybeSingle();
  if (error) throw error;
  return data as unknown as ProductWithMedia | null;
}

/** Applies the house style to a product's name and text before it's saved. */
function tidyProductText<T extends { name?: string; description?: string | null }>(input: T): T {
  const out = { ...input };
  if (typeof out.name === "string") out.name = formatProductTitle(out.name);
  if (typeof out.description === "string") out.description = cleanProductText(out.description);
  return out;
}

function tidyVariant<T extends { option_value?: string }>(input: T): T {
  if (typeof input.option_value !== "string") return input;
  return { ...input, option_value: input.option_value.split(" / ").map(formatProductTitle).join(" / ") };
}

export async function createProduct(
  supabase: Client,
  input: ProductInsert,
): Promise<ProductRow> {
  const { data, error } = await supabase
    .from("products")
    .insert(tidyProductText(input))
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateProduct(
  supabase: Client,
  id: string,
  patch: ProductUpdate,
): Promise<ProductRow> {
  const { data, error } = await supabase
    .from("products")
    .update(tidyProductText(patch))
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

/** Bulk single/multi delete: soft-deletes by archiving, same as the single-item flow. */
export async function bulkArchiveProducts(supabase: Client, ids: string[]): Promise<void> {
  const { error } = await supabase.from("products").update({ status: "archived" }).in("id", ids);
  if (error) throw error;
}

/** Hard delete — for a product that's already archived. Images, variants,
 *  reviews etc. cascade with it; past order line items keep their own
 *  snapshot (name/price) and just lose the product link. Cannot be undone. */
export async function deleteProductPermanently(supabase: Client, id: string): Promise<void> {
  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) throw error;
}

export async function bulkDeleteProductsPermanently(supabase: Client, ids: string[]): Promise<void> {
  const { error } = await supabase.from("products").delete().in("id", ids);
  if (error) throw error;
}

/** Bulk approve/reject from moderation. Rejected products are stored as
 *  "archived" — same as the single-item Reject button — there's no separate
 *  "rejected" status in the database. */
export async function bulkSetProductStatus(
  supabase: Client,
  ids: string[],
  status: "published" | "archived",
): Promise<void> {
  const { error } = await supabase.from("products").update({ status }).in("id", ids);
  if (error) throw error;
}

export async function addProductImage(
  supabase: Client,
  productId: string,
  url: string,
  sortOrder: number,
  /** Tie the photo to one colour variant; omit to show it for every colour. */
  variantId?: string | null,
): Promise<ProductImageRow> {
  const { data, error } = await supabase
    .from("product_images")
    .insert({ product_id: productId, url, sort_order: sortOrder, variant_id: variantId ?? null })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function removeProductImage(supabase: Client, id: string): Promise<void> {
  const { error } = await supabase.from("product_images").delete().eq("id", id);
  if (error) throw error;
}

export async function uploadProductImage(
  supabase: Client,
  productId: string,
  file: File,
): Promise<string> {
  return uploadMedia(supabase, "product-media", `${productId}/${crypto.randomUUID()}.${fileExt(file)}`, file);
}

/** A product's extra categories, beyond its primary category_id — lets it
 *  show up under more than one of the vendor's assigned categories. */
export async function listProductCategories(
  supabase: Client,
  productId: string,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("product_categories")
    .select("category_id")
    .eq("product_id", productId);
  if (error) throw error;
  return data.map((row) => row.category_id);
}

/** Replaces a product's extra-category set with exactly this list. */
export async function setProductCategories(
  supabase: Client,
  productId: string,
  categoryIds: string[],
): Promise<void> {
  const { error: deleteError } = await supabase
    .from("product_categories")
    .delete()
    .eq("product_id", productId);
  if (deleteError) throw deleteError;

  if (categoryIds.length === 0) return;

  const { error: insertError } = await supabase
    .from("product_categories")
    .insert(categoryIds.map((category_id) => ({ product_id: productId, category_id })));
  if (insertError) throw insertError;
}

type ProductVariantInsert = Database["public"]["Tables"]["product_variants"]["Insert"];

/** e.g. { option_name: "Color", option_value: "Red", stock_quantity: 10 } — a
 *  vendor can add as many of these as needed (Color, Size, ...); the
 *  storefront groups them by option_name automatically. */
export async function createProductVariant(
  supabase: Client,
  input: ProductVariantInsert,
): Promise<ProductVariantRow> {
  const { data, error } = await supabase
    .from("product_variants")
    .insert(tidyVariant(input))
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateProductVariant(
  supabase: Client,
  id: string,
  patch: Partial<Pick<ProductVariantRow, "price_override" | "stock_quantity" | "sku">>,
): Promise<ProductVariantRow> {
  const { data, error } = await supabase
    .from("product_variants")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function removeProductVariant(supabase: Client, id: string): Promise<void> {
  const { error } = await supabase.from("product_variants").delete().eq("id", id);
  if (error) throw error;
}

export type PublishedProductsFilter = {
    categoryId?: string;
    vendorId?: string;
    minPrice?: number;
    maxPrice?: number;
    sort?: "newest" | "price_asc" | "price_desc";
    search?: string;
    /** Substring match on the product name — for pickers where partial words must match. */
    nameContains?: string;
    productIds?: string[];
    /** Only products with their own discount ("was" price above the price). */
    onSale?: boolean;
    limit?: number;
    /** Pick from every match with shades of one design kept apart, instead of
     *  just the newest `limit` products. */
    diverse?: boolean;
};

async function publishedQuery(
  supabase: Client,
  select: string,
  filter?: PublishedProductsFilter,
) {
  let query = supabase
    .from("products")
    .select(select)
    .eq("status", "published");

  if (filter?.productIds) query = query.in("id", filter.productIds);
  if (filter?.categoryId) {
    // A main category also shows everything listed in its sub-categories.
    const { data: subs, error: subsError } = await supabase
      .from("categories")
      .select("id")
      .eq("parent_id", filter.categoryId);
    if (subsError) throw subsError;
    query = query.in("category_id", [filter.categoryId, ...(subs ?? []).map((c) => c.id)]);
  }
  if (filter?.vendorId) query = query.eq("vendor_id", filter.vendorId);
  if (typeof filter?.minPrice === "number") query = query.gte("price", filter.minPrice);
  if (typeof filter?.maxPrice === "number") query = query.lte("price", filter.maxPrice);
  if (filter?.search) {
    query = query.textSearch("search_vector", filter.search, {
      type: "websearch",
      config: "english",
    });
  }
  if (filter?.nameContains) {
    const escaped = filter.nameContains.replace(/[\\%_]/g, (c) => `\\${c}`);
    query = query.ilike("name", `%${escaped}%`);
  }

  if (filter?.sort === "price_asc") query = query.order("price", { ascending: true });
  else if (filter?.sort === "price_desc") query = query.order("price", { ascending: false });
  else query = query.order("created_at", { ascending: false });
  // equal prices must keep one order, or pages would repeat and skip products
  query = query.order("id", { ascending: true });

  if (filter?.limit) query = query.limit(filter.limit);

  if (filter?.onSale) query = query.not("compare_at_price", "is", null);

  // wrapped: returning the builder itself from an async function would run it
  return { query };
}

/** a "was" price only counts as a discount when it is above the price */
const discounted = (p: { price: number; compare_at_price: number | null }) =>
  p.compare_at_price !== null && p.compare_at_price > p.price;

/** a price sort is the shopper's choice; otherwise the best matches come first */
const ranksSearch = (filter?: PublishedProductsFilter) =>
  !!filter?.search && (!filter.sort || filter.sort === "newest");

/** Public catalogue browse: published products from approved vendors. */
export async function listPublishedProducts(
  supabase: Client,
  filter?: PublishedProductsFilter,
): Promise<ProductWithMedia[]> {
  if (filter?.productIds && filter.productIds.length === 0) return [];

  if (filter?.diverse) {
    const rows = spread(await productIndex(supabase, filter), filter, (r) => r);
    return cardsByIds(supabase, rows.slice(0, filter.limit).map((r) => r.id));
  }

  // Card fields only: callers render lists. The product page loads the full
  // product separately (getProductBySlug).
  const { query } = await publishedQuery(supabase, PRODUCT_CARD_SELECT, filter);
  const { data, error } = await query;
  if (error) throw error;
  const rows = data as unknown as ProductWithMedia[];
  const list = filter?.onSale ? rows.filter(discounted) : rows;
  return ranksSearch(filter) ? rankBySearch(list, filter!.search!) : list;
}

export type ProductPage = { products: ProductWithMedia[]; total: number };

/** The few fields that decide a list's order, a small fraction of a full card. */
const INDEX_SELECT = "id, name, vendor_id, brand, tags, price, compare_at_price";
/** Which photos a product has and the option each one shows. Asked for by id, a
 *  few products at a time: over a whole sorted list it takes seconds. */
const INDEX_PHOTOS_SELECT = "id, product_images(id, sort_order, product_variants(option_name, option_value))";

interface IndexRow {
  id: string;
  name: string;
  vendor_id: string;
  brand: string | null;
  tags: string[] | null;
  price: number;
  compare_at_price: number | null;
  product_images: { id: string; sort_order: number; product_variants: { option_name: string; option_value: string } | null }[];
}

/** Every match, in groups that are shown one after the other: better search
 *  matches first, and products without a photo at the very end. */
async function productIndex(supabase: Client, filter: PublishedProductsFilter): Promise<IndexRow[][]> {
  let found: Omit<IndexRow, "product_images">[] = [];
  // the database answers with at most 1000 rows at a time
  for (let from = 0; ; from += 1000) {
    const { query } = await publishedQuery(supabase, INDEX_SELECT, { ...filter, limit: undefined });
    const { data, error } = await query.range(from, from + 999);
    if (error) throw error;
    found.push(...(data as unknown as IndexRow[]));
    if (data.length < 1000) break;
  }
  if (filter.onSale) found = found.filter(discounted);
  const photos = new Map(
    (await byIdChunks<Pick<IndexRow, "id" | "product_images">>(supabase, INDEX_PHOTOS_SELECT, found.map((r) => r.id))).map(
      (r) => [r.id, r.product_images],
    ),
  );
  const rows: IndexRow[] = found.map((r) => ({ ...r, product_images: photos.get(r.id) ?? [] }));
  const withPhoto = rows.filter((r) => r.product_images.length);
  const tiers = ranksSearch(filter) ? searchTiers(withPhoto, filter.search!) : [withPhoto];
  return [...tiers, rows.filter((r) => !r.product_images.length)];
}

/** Shades of one design are kept apart, unless the shopper sorts by price. */
function spread<T>(groups: T[][], filter: PublishedProductsFilter, rowOf: (item: T) => IndexRow): T[] {
  if (filter.sort === "price_asc" || filter.sort === "price_desc") return groups.flat();
  const out: T[] = [];
  for (const group of groups) {
    const last = out[out.length - 1];
    out.push(...diversify(group, (item) => familyKey(rowOf(item)), last && familyKey(rowOf(last))));
  }
  return out;
}

/** Rows by id, in parts so no address gets too long and no query runs too long,
 *  a few at a time so one visitor doesn't keep the whole database busy. */
async function byIdChunks<T>(
  supabase: Client,
  select: string,
  ids: string[],
  table: "products" | "product_images" = "products",
): Promise<T[]> {
  const chunks = Array.from({ length: Math.ceil(ids.length / 60) }, (_, i) => ids.slice(i * 60, i * 60 + 60));
  const parts: T[][] = [];
  let next = 0;
  const worker = async () => {
    while (next < chunks.length) {
      const at = next++;
      const { data, error } = await supabase.from(table).select(select).in("id", chunks[at]);
      if (error) throw error;
      parts[at] = data as unknown as T[];
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return parts.flat();
}

/** Listing cards for these ids, in the same order. */
async function cardsByIds(supabase: Client, ids: string[]): Promise<ProductWithMedia[]> {
  const found = await byIdChunks<ProductWithMedia>(supabase, PRODUCT_CARD_SELECT, ids);
  const byId = new Map(found.map((p) => [p.id, p]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** One page of the same list, with how many products there are in all. The
 *  order is worked out over every match, so pages never repeat a product. */
export async function listPublishedProductsPage(
  supabase: Client,
  filter: PublishedProductsFilter,
  offset: number,
  size: number,
): Promise<ProductPage> {
  if (filter.productIds && filter.productIds.length === 0) return { products: [], total: 0 };
  const rows = spread(await productIndex(supabase, filter), filter, (r) => r);
  const ids = rows.slice(offset, offset + size).map((r) => r.id);
  return { products: await cardsByIds(supabase, ids), total: rows.length };
}

/** A product as one listing card: the product itself, or one of its colours. */
export type ListingCard = {
  product: Omit<ProductWithMedia, "product_images" | "product_variants">;
  colour: string | null;
  imageUrl: string | undefined;
  href: string;
  name: string;
};
/** `total` counts products, `totalCards` the cards to page through. */
export type ListingCardPage = { cards: ListingCard[]; total: number; totalCards: number };

/** The cards an index row will have. Its photos aren't loaded yet, so each
 *  card's `imageUrl` is the photo's id. */
function rowCards(row: IndexRow, search?: string) {
  const images = [...row.product_images].sort((a, b) => a.sort_order - b.sort_order);
  const variants = new Map<string, { id: string; option_name: string; option_value: string }>();
  const tagged = images.map((i) => {
    const v = i.product_variants;
    const id = v && `${v.option_name}|${v.option_value}`;
    if (v && id) variants.set(id, { id, ...v });
    return { url: i.id, sort_order: i.sort_order, variant_id: id };
  });
  const options = [...variants.values()];
  // "white slipper": just the white one
  const named = search ? colourInSearch(options, search) : null;
  return listingCards({ slug: "", name: row.name, product_variants: options, product_images: tagged }, named);
}

/** One page of a storefront grid, where every colour with its own photo is a
 *  card. Colours of one product are spread out like shades of one design. */
export async function listProductCardsPage(
  supabase: Client,
  filter: PublishedProductsFilter,
  offset: number,
  size: number,
): Promise<ListingCardPage> {
  if (filter.productIds && filter.productIds.length === 0) return { cards: [], total: 0, totalCards: 0 };
  const groups = await productIndex(supabase, filter);
  const all = spread(
    groups.map((rows) => rows.flatMap((row) => rowCards(row, filter.search).map((card) => ({ row, card })))),
    filter,
    (c) => c.row,
  );
  const page = all.slice(offset, offset + size);
  const [found, photos] = await Promise.all([
    byIdChunks<ListingCard["product"]>(supabase, PRODUCT_CARD_BASE, [...new Set(page.map((c) => c.row.id))]),
    byIdChunks<{ id: string; url: string }>(supabase, "id, url", page.flatMap((c) => c.card.imageUrl ?? []), "product_images"),
  ]);
  const products = new Map(found.map((p) => [p.id, p]));
  const urls = new Map(photos.map((i) => [i.id, i.url]));
  const cards = page.flatMap(({ row, card }): ListingCard[] => {
    const product = products.get(row.id);
    if (!product) return [];
    return [
      {
        product,
        colour: card.colour,
        imageUrl: card.imageUrl && urls.get(card.imageUrl),
        href: `/product/${product.slug}${card.href.slice("/product/".length)}`,
        name: card.name,
      },
    ];
  });
  return { cards, total: groups.flat().length, totalCards: all.length };
}

export type ProductShade = { id: string; name: string; slug: string; price: number; imageUrl: string };

/** The other shades of a product's design that are their own listings, with a photo. */
export async function listProductShades(
  supabase: Client,
  product: { id: string; name: string; vendor_id: string },
): Promise<ProductShade[]> {
  const base = designName(product.name).replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data, error } = await supabase
    .from("products")
    .select("id, name, slug, price, vendor_id, product_images(url, sort_order)")
    .eq("status", "published")
    .eq("vendor_id", product.vendor_id)
    .neq("id", product.id)
    .ilike("name", `${base}%`)
    .order("name")
    .limit(200);
  if (error) throw error;
  const key = familyKey(product);
  type Row = Omit<ProductShade, "imageUrl"> & { vendor_id: string; product_images: { url: string; sort_order: number }[] };
  return (data as unknown as Row[]).flatMap((p) => {
    const imageUrl = mainImageUrl(p.product_images);
    return imageUrl && familyKey(p) === key ? [{ id: p.id, name: p.name, slug: p.slug, price: p.price, imageUrl }] : [];
  });
}

/** Live products for a hand-picked list of slugs, as listing cards. */
export async function listProductsBySlugs(supabase: Client, slugs: string[]): Promise<ProductWithMedia[]> {
  if (!slugs.length) return [];
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_CARD_SELECT)
    .in("slug", slugs)
    .eq("status", "published");
  if (error) throw error;
  return data as unknown as ProductWithMedia[];
}

export async function getPublishedProductBySlug(
  supabase: Client,
  vendorId: string,
  slug: string,
): Promise<ProductWithMedia | null> {
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_WITH_MEDIA_SELECT)
    .eq("vendor_id", vendorId)
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  return data as unknown as ProductWithMedia | null;
}

/** Products by id, across any vendor — for admin pickers (e.g. scoping a
 *  promotion to specific products) that need to resolve a saved id list back
 *  into display names. */
export async function getProductsByIds(
  supabase: Client,
  ids: string[],
): Promise<{ id: string; name: string; slug: string; price: number; vendors: { store_name: string } | null }[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from("products")
    .select("id, name, slug, price, vendors(store_name)")
    .in("id", ids);
  if (error) throw error;
  return data as unknown as {
    id: string;
    name: string;
    slug: string;
    price: number;
    vendors: { store_name: string } | null;
  }[];
}

/** Storefront categories: only those with published products (see nonEmptyCategories). */
export async function listShopCategories(supabase: Client): Promise<CategoryRow[]> {
  const [categories, counts] = await Promise.all([
    listCategories(supabase),
    supabase.from("category_product_counts").select("category_id, product_count"),
  ]);
  if (counts.error) throw counts.error;
  const countById = new Map(
    (counts.data ?? []).map((r) => [r.category_id, r.product_count]),
  );
  return nonEmptyCategories(categories, countById);
}

export async function listCategories(supabase: Client): Promise<CategoryRow[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .order("sort_order")
    .order("name");
  if (error) throw error;
  return data;
}

/** Admin moderation: every product, optionally filtered to pending-only. */
export async function listAllProductsForModeration(
  supabase: Client,
  pendingOnly?: boolean,
): Promise<ProductWithMedia[]> {
  // The database answers with at most 1000 rows at a time
  const all: ProductWithMedia[] = [];
  for (let from = 0; ; from += 1000) {
    let query = supabase
      .from("products")
      .select(PRODUCT_WITH_MEDIA_SELECT)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + 999);
    if (pendingOnly) query = query.eq("status", "pending");
    const { data, error } = await query;
    if (error) throw error;
    all.push(...(data as unknown as ProductWithMedia[]));
    if (data.length < 1000) return all;
  }
}

// ── Bulk upload (CSV) ─────────────────────────────────────────────────────

const PRODUCT_TEMPLATE_HEADERS = [
  "name",
  "description",
  "category",
  "price",
  "compare_at_price",
  "stock_quantity",
  "sku",
  "brand",
  "tags",
  "weight_grams",
  "image_urls",
] as const;

/** A reference CSV vendors/admins can fill in and re-upload: headers, one
 *  filled-in dummy row, and a comment block listing the real category names
 *  this store uses (so "category" values actually match). */
export function buildProductTemplateCsv(categories: CategoryRow[]): string {
  const sampleCategory = categories.find((c) => c.parent_id !== null)?.name ?? categories[0]?.name ?? "";
  const rows: string[][] = [
    [...PRODUCT_TEMPLATE_HEADERS],
    [
      "Sample Cotton T-Shirt",
      "Soft 100% cotton t-shirt, available in multiple sizes.",
      sampleCategory,
      "999",
      "1299",
      "50",
      "SKU-0001",
      "Sample Brand",
      "cotton;casual;unisex",
      "250",
      "https://example.com/image1.jpg|https://example.com/image2.jpg",
    ],
  ];
  let csv = toCsv(rows) + "\r\n\r\n";
  csv += "# This row is a dummy example — replace it (and add more rows) with your own products, then remove this line.\r\n";
  csv += "# price is required. Leave stock_quantity blank for always-in-stock.\r\n";
  csv += "# tags: separate multiple with  ;      image_urls: separate multiple with  |\r\n";
  csv += "# category must match one of the names below exactly (case doesn't matter). Leave blank for uncategorized.\r\n";
  const names = categories.map((c) => c.name);
  for (let i = 0; i < names.length; i += 6) {
    csv += "# " + names.slice(i, i + 6).join(", ") + "\r\n";
  }
  return csv;
}

interface ParsedProductRow {
  rowNumber: number;
  name: string;
  description: string | null;
  categoryName: string;
  price: number;
  compare_at_price: number | null;
  stock_quantity: number | null;
  sku: string | null;
  brand: string | null;
  tags: string[];
  weight_grams: number | null;
  image_urls: string[];
}

/** Parses the uploaded CSV back into rows, skipping blank lines and lines
 *  starting with "#" (the template's own comment block). Doesn't touch the
 *  database — validation + category/slug resolution happens in bulkCreateProducts. */
export function parseProductCsv(text: string): { rows: ParsedProductRow[]; errors: { row: number; message: string }[] } {
  const raw = parseCsv(text).filter((r) => r.some((cell) => cell.trim() !== "") && !(r[0] ?? "").trim().startsWith("#"));
  if (raw.length === 0) return { rows: [], errors: [] };

  const header = raw[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const idx = {
    name: col("name"),
    description: col("description"),
    category: col("category"),
    price: col("price"),
    compareAtPrice: col("compare_at_price"),
    stockQuantity: col("stock_quantity"),
    sku: col("sku"),
    brand: col("brand"),
    tags: col("tags"),
    weightGrams: col("weight_grams"),
    imageUrls: col("image_urls"),
  };
  if (idx.name === -1 || idx.price === -1) {
    return { rows: [], errors: [{ row: 1, message: 'The file needs at least "name" and "price" columns.' }] };
  }

  const rows: ParsedProductRow[] = [];
  const errors: { row: number; message: string }[] = [];
  for (let i = 1; i < raw.length; i++) {
    const r = raw[i];
    const rowNumber = i + 1; // 1-based, matches what a spreadsheet shows
    const name = (r[idx.name] ?? "").trim();
    const priceText = (r[idx.price] ?? "").trim();
    if (!name && !priceText) continue;
    if (!name) {
      errors.push({ row: rowNumber, message: "Missing name." });
      continue;
    }
    const price = Number(priceText);
    if (!priceText || Number.isNaN(price) || price < 0) {
      errors.push({ row: rowNumber, message: `Missing or invalid price for "${name}".` });
      continue;
    }
    const compareAtText = idx.compareAtPrice >= 0 ? (r[idx.compareAtPrice] ?? "").trim() : "";
    const stockText = idx.stockQuantity >= 0 ? (r[idx.stockQuantity] ?? "").trim() : "";
    const weightText = idx.weightGrams >= 0 ? (r[idx.weightGrams] ?? "").trim() : "";

    rows.push({
      rowNumber,
      name,
      description: idx.description >= 0 ? (r[idx.description] ?? "").trim() || null : null,
      categoryName: idx.category >= 0 ? (r[idx.category] ?? "").trim() : "",
      price,
      compare_at_price: compareAtText ? Number(compareAtText) : null,
      stock_quantity: stockText ? Number(stockText) : null,
      sku: idx.sku >= 0 ? (r[idx.sku] ?? "").trim() || null : null,
      brand: idx.brand >= 0 ? (r[idx.brand] ?? "").trim() || null : null,
      tags:
        idx.tags >= 0
          ? (r[idx.tags] ?? "")
              .split(";")
              .map((t) => t.trim())
              .filter(Boolean)
          : [],
      weight_grams: weightText ? Number(weightText) : null,
      image_urls:
        idx.imageUrls >= 0
          ? (r[idx.imageUrls] ?? "")
              .split("|")
              .map((u) => u.trim())
              .filter(Boolean)
          : [],
    });
  }
  return { rows, errors };
}

export interface BulkUploadResult {
  created: number;
  /** Rows that matched a product this store already has (same name, or same
   *  SKU) and refreshed its price instead of creating a duplicate. */
  updated: number;
  errors: { row: number; message: string }[];
}

/** Same product name regardless of case or spacing. */
function nameKey(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Creates one product per valid row (status "pending" if it has at least one
 *  image URL, else "draft" — so nothing goes to moderation without a photo).
 *  Rows that fail validation, or whose category name doesn't match, are
 *  skipped and reported; nothing partially writes for a bad row. */
export async function bulkCreateProductsFromCsv(
  supabase: Client,
  vendorId: string,
  csvText: string,
): Promise<BulkUploadResult> {
  const { rows, errors } = parseProductCsv(csvText);
  const allErrors = [...errors];
  if (rows.length === 0) return { created: 0, updated: 0, errors: allErrors };

  // This store's existing products, so a re-upload (e.g. a grocery price list)
  // updates prices instead of adding duplicates. SKU wins over name when given.
  const { data: existing, error: existingError } = await supabase
    .from("products")
    .select("id, name, sku")
    .eq("vendor_id", vendorId)
    .neq("status", "archived");
  if (existingError) throw existingError;
  const byName = new Map<string, string[]>();
  const bySku = new Map<string, string[]>();
  const remember = (id: string, name: string, sku: string | null) => {
    byName.set(nameKey(name), [...(byName.get(nameKey(name)) ?? []), id]);
    if (sku?.trim()) bySku.set(sku.trim().toLowerCase(), [...(bySku.get(sku.trim().toLowerCase()) ?? []), id]);
  };
  for (const p of existing ?? []) remember(p.id, p.name, p.sku);

  let updated = 0;
  const newRows: ParsedProductRow[] = [];
  for (const row of rows) {
    const matches = (row.sku && bySku.get(row.sku.toLowerCase())) || byName.get(nameKey(row.name));
    if (!matches?.length) {
      newRows.push(row);
      continue;
    }
    // Only the money and stock columns change; name, photos, category and
    // status stay as they are. A blank stock cell leaves stock untouched.
    const patch: ProductUpdate = { price: row.price, compare_at_price: row.compare_at_price };
    if (row.stock_quantity !== null) patch.stock_quantity = row.stock_quantity;
    const { error } = await supabase.from("products").update(patch).in("id", matches);
    if (error) {
      allErrors.push({ row: row.rowNumber, message: `Couldn't update the price of "${row.name}": ${error.message}` });
      continue;
    }
    updated++;
  }
  if (newRows.length === 0) return { created: 0, updated, errors: allErrors };

  const categories = await listCategories(supabase);
  const categoryByName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c.id]));

  // Any sub-category is allowed (the admin checks it when approving). A main
  // category that has sub-categories isn't, so products land where shoppers browse.
  const hasChildren = new Set(categories.filter((c) => c.parent_id).map((c) => c.parent_id as string));

  let created = 0;
  for (const row of newRows) {
    // the same name twice in one file: the second row updates the first
    const sameFile = byName.get(nameKey(row.name));
    if (sameFile?.length) {
      const { error } = await supabase
        .from("products")
        .update({ price: row.price, compare_at_price: row.compare_at_price })
        .in("id", sameFile);
      if (error) allErrors.push({ row: row.rowNumber, message: error.message });
      else updated++;
      continue;
    }

    let categoryId: string | null = null;
    if (row.categoryName) {
      categoryId = categoryByName.get(row.categoryName.toLowerCase()) ?? null;
      if (!categoryId) {
        allErrors.push({ row: row.rowNumber, message: `Category "${row.categoryName}" not found — skipped.` });
        continue;
      }
      if (hasChildren.has(categoryId)) {
        allErrors.push({
          row: row.rowNumber,
          message: `"${row.categoryName}" is a main category — use one of its sub-categories instead. Skipped.`,
        });
        continue;
      }
    } else {
      // No category given: use the best match for the product name.
      categoryId = suggestCategories(row.name, categories, 1)[0]?.id ?? null;
    }

    const slug = `${row.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}-${row.rowNumber}`;
    const insert: ProductInsert = {
      vendor_id: vendorId,
      category_id: categoryId,
      name: row.name,
      slug,
      description: row.description,
      price: row.price,
      compare_at_price: row.compare_at_price,
      stock_quantity: row.stock_quantity,
      sku: row.sku,
      brand: row.brand,
      tags: row.tags,
      weight_grams: row.weight_grams,
      status: row.image_urls.length > 0 ? "pending" : "draft",
    };

    const { data: product, error } = await supabase.from("products").insert(tidyProductText(insert)).select("id").single();
    if (error || !product) {
      allErrors.push({ row: row.rowNumber, message: error?.message ?? `Could not create "${row.name}".` });
      continue;
    }

    if (row.image_urls.length > 0) {
      const imagesPayload = row.image_urls.map((url, i) => ({
        product_id: product.id,
        url,
        sort_order: i,
      }));
      const { error: imgError } = await supabase.from("product_images").insert(imagesPayload);
      if (imgError) {
        allErrors.push({ row: row.rowNumber, message: `"${row.name}" was created, but its photos failed to save: ${imgError.message}` });
      }
    }

    remember(product.id, row.name, row.sku);
    created++;
  }

  return { created, updated, errors: allErrors };
}

// ---------------------------------------------------------------- vendor price (super admin only)

/** What KMO pays the vendor for a product it lists on their behalf. RLS lets
 *  only the super admin read or write it; for anyone else this returns null. */
export async function getVendorPrice(supabase: Client, productId: string): Promise<number | null> {
  const { data } = await supabase.from("product_costs").select("vendor_price").eq("product_id", productId).maybeSingle();
  return data ? Number(data.vendor_price) : null;
}

/** Set (or with null, clear) a product's vendor price. */
export async function setVendorPrice(supabase: Client, productId: string, vendorPrice: number | null): Promise<void> {
  const table = supabase.from("product_costs");
  const { error } =
    vendorPrice === null
      ? await table.delete().eq("product_id", productId)
      : await table.upsert({ product_id: productId, vendor_price: vendorPrice, updated_at: new Date().toISOString() });
  if (error) throw error;
}

// ---------------------------------------------------------------- product video

export const MAX_VIDEO_MB = 50;

/** Uploads an MP4/WebM and stores it on the product. */
export async function uploadProductVideo(supabase: Client, productId: string, file: File): Promise<string> {
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`Video must be under ${MAX_VIDEO_MB} MB.`);
  const url = await uploadMedia(supabase, "product-media", `${productId}/video-${crypto.randomUUID()}.${fileExt(file, "mp4")}`, file);
  const { error: ue } = await supabase.from("products").update({ video_url: url }).eq("id", productId);
  if (ue) throw ue;
  return url;
}

export async function removeProductVideo(supabase: Client, productId: string, url: string): Promise<void> {
  await removeMedia(supabase, url).catch(() => undefined);
  const { error } = await supabase.from("products").update({ video_url: null }).eq("id", productId);
  if (error) throw error;
}

/** Private purchase (wholesaler) price. Only the owning vendor and admins can read it. */
export async function getProductPurchasePrice(supabase: Client, productId: string): Promise<number | null> {
  const { data, error } = await supabase
    .from("product_purchase_prices" as never)
    .select("purchase_price")
    .eq("product_id", productId)
    .maybeSingle();
  if (error) throw error;
  const row = data as { purchase_price: number } | null;
  return row ? Number(row.purchase_price) : null;
}

/** Saves the purchase price, or clears it when empty/null. */
export async function setProductPurchasePrice(
  supabase: Client,
  productId: string,
  price: number | null,
): Promise<void> {
  if (price === null) {
    const { error } = await supabase.from("product_purchase_prices" as never).delete().eq("product_id", productId);
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from("product_purchase_prices" as never)
    .upsert({ product_id: productId, purchase_price: price, updated_at: new Date().toISOString() } as never);
  if (error) throw error;
}
