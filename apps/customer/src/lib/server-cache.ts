import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import {
  getPlatformSettings,
  listActivePromotions,
  listCategories,
  listShopCategories,
} from "@kmo/shared/api";

/** How long shared storefront data is reused before the database is asked again. */
export const PUBLIC_CACHE_SECONDS = 300;

/** Names the admin panel's saves clear at once, through /api/refresh. */
export const SHOP_CACHE_TAGS = {
  categories: "shop-categories",
  platform_settings: "shop-settings",
  promotions: "shop-promotions",
} as const;

/** How long one server read is kept, by the table it asks. */
function cacheRuleFor(input: RequestInfo | URL) {
  const url = input instanceof Request ? input.url : String(input);
  const table = /\/rest\/v1\/(categories|platform_settings|promotions)\b/.exec(url)?.[1] as
    | keyof typeof SHOP_CACHE_TAGS
    | undefined;
  return {
    revalidate: PUBLIC_CACHE_SECONDS,
    tags: table ? [SHOP_CACHE_TAGS[table]] : [],
  };
}

/** Public, logged-out reads, so a cached answer is safe to share with every visitor. */
function publicClient(init?: { cacheReads?: boolean }) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
    global: init?.cacheReads
      ? {
          // Every read the server makes is kept for 5 minutes and shared by all
          // visitors and bots, so a page view doesn't reach the database each time.
          fetch: (input, options) =>
            fetch(input, {
              ...options,
              ...((options?.method ?? "GET").toUpperCase() === "GET"
                ? { next: cacheRuleFor(input) }
                : {}),
            }),
        }
      : undefined,
  });
}

/** Server pages: public reads, each answer reused for 5 minutes. */
export function cachedServerSupabase() {
  return publicClient({ cacheReads: true });
}

/** The same public reads, always asked from the database. */
export function freshServerSupabase() {
  return publicClient();
}

// The promotions query carries the current time, so its address is new every
// time; it is cached by name instead.
const promoOpts = { revalidate: PUBLIC_CACHE_SECONDS, tags: [SHOP_CACHE_TAGS.promotions] };
const categoryOpts = { revalidate: PUBLIC_CACHE_SECONDS, tags: [SHOP_CACHE_TAGS.categories] };
const settingsOpts = { revalidate: PUBLIC_CACHE_SECONDS, tags: [SHOP_CACHE_TAGS.platform_settings] };

export const cachedActivePromotions = unstable_cache(
  (limit: number) => listActivePromotions(publicClient(), limit),
  ["active-promotions"],
  promoOpts,
);

export const cachedShopCategoriesServer = unstable_cache(
  () => listShopCategories(publicClient()),
  ["shop-categories"],
  categoryOpts,
);

export const cachedCategoriesServer = unstable_cache(() => listCategories(publicClient()), ["all-categories"], categoryOpts);

export const cachedSettingsServer = unstable_cache(() => getPlatformSettings(publicClient()), ["platform-settings"], settingsOpts);
