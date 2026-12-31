import { listProductCardsPage, listPublishedProducts, listPublishedProductsPage } from "@kmo/shared/api";
import { CARDS_PER_PAGE } from "@/lib/listing-page";
import { cachedServerSupabase, freshServerSupabase } from "@/lib/server-cache";

/** Storefront product lists, shared by every shopper for 10 minutes from
 *  Vercel's cache, so the database sends each list once, not once per visit.
 *  Read without a login: only what any visitor may see is ever cached. */
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const text = (key: string) => p.get(key)?.slice(0, 500) || undefined;
  const num = (key: string) => {
    const n = Number(p.get(key) || NaN);
    return Number.isFinite(n) ? n : undefined;
  };
  const sort = p.get("sort");
  // the order of a list is read once and reused by all of its pages
  const supabase = cachedServerSupabase();
  try {
    const filter = {
      categoryId: text("categoryId"),
      vendorId: text("vendorId"),
      search: text("search"),
      // a long hand-picked list (a promotion) is comma separated
      productIds: p.has("productIds") ? (p.get("productIds") ?? "").split(",").filter(Boolean) : undefined,
      minPrice: num("minPrice"),
      maxPrice: num("maxPrice"),
      limit: num("limit"),
      sort: sort === "price_asc" || sort === "price_desc" || sort === "newest" ? (sort as "newest" | "price_asc" | "price_desc") : undefined,
      onSale: p.get("onSale") === "true",
      diverse: p.get("diverse") === "true",
    };
    // with an offset: one page of the list, for "Load more"
    const page = num("offset");
    const offset = page === undefined ? undefined : Math.max(0, Math.floor(page));
    const read = (client: typeof supabase) =>
      offset === undefined
        ? listPublishedProducts(client, filter)
        // the website asks for cards (one per colour); the mobile app for products
        : p.get("cards") === "true"
          ? listProductCardsPage(client, filter, offset, CARDS_PER_PAGE)
          : listPublishedProductsPage(client, filter, offset, 24);
    let body = await read(supabase);
    // A new store opened before its first upload: a kept "no products" answer
    // would hide the uploads for up to an hour, so it is asked again and not kept.
    const emptyStore = () => !!filter.vendorId && !filter.search && !offset && ("total" in body ? body.total : body.length) === 0;
    if (emptyStore()) body = await read(freshServerSupabase());
    return Response.json(body, {
      headers: {
        "Cache-Control": emptyStore()
          ? "public, max-age=0, s-maxage=15"
          : "public, max-age=60, s-maxage=600, stale-while-revalidate=3600",
      },
    });
  } catch {
    return Response.json({ error: "Could not load products." }, { status: 500 });
  }
}
