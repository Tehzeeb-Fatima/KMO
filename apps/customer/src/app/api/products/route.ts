import { listPublishedProducts } from "@kmo/shared/api";
import { createClient } from "@supabase/supabase-js";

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
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );
  try {
    const products = await listPublishedProducts(supabase, {
      categoryId: text("categoryId"),
      vendorId: text("vendorId"),
      search: text("search"),
      // a long hand-picked list (a promotion) is comma separated
      productIds: p.has("productIds") ? (p.get("productIds") ?? "").split(",").filter(Boolean) : undefined,
      minPrice: num("minPrice"),
      maxPrice: num("maxPrice"),
      limit: num("limit"),
      sort: sort === "price_asc" || sort === "price_desc" || sort === "newest" ? sort : undefined,
      onSale: p.get("onSale") === "true",
    });
    return Response.json(products, {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=600, stale-while-revalidate=3600" },
    });
  } catch {
    return Response.json({ error: "Could not load products." }, { status: 500 });
  }
}
