import {
  cachedActivePromotions,
  cachedCategoriesServer,
  cachedSettingsServer,
  cachedShopCategoriesServer,
  PUBLIC_CACHE_SECONDS,
} from "@/lib/server-cache";

/** Storefront data that rarely changes (categories, live deals, site settings),
 *  answered from the site's cache for 5 minutes instead of every visitor's
 *  browser asking the database. Only what any visitor may read is served. */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  try {
    let body: unknown;
    switch (kind) {
      case "shop-categories":
        body = await cachedShopCategoriesServer();
        break;
      case "categories":
        body = await cachedCategoriesServer();
        break;
      case "promotions": {
        const n = Number(new URL(request.url).searchParams.get("limit"));
        // a few fixed sizes, so the cache holds a handful of answers
        body = await cachedActivePromotions(n > 0 && n <= 50 ? 50 : 100);
        break;
      }
      case "settings":
        body = await cachedSettingsServer();
        break;
      default:
        return Response.json({ error: "Not found." }, { status: 404 });
    }
    return Response.json(body, {
      headers: {
        "Cache-Control": `public, max-age=60, s-maxage=${PUBLIC_CACHE_SECONDS}, stale-while-revalidate=3600`,
      },
    });
  } catch {
    return Response.json({ error: "Could not load." }, { status: 500 });
  }
}
