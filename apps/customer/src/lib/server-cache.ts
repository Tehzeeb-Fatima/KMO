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
                ? { next: { revalidate: PUBLIC_CACHE_SECONDS } }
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

// The promotions query carries the current time, so its address is new every
// time; it is cached by name instead.
const opts = { revalidate: PUBLIC_CACHE_SECONDS };

export const cachedActivePromotions = unstable_cache(
  (limit: number) => listActivePromotions(publicClient(), limit),
  ["active-promotions"],
  opts,
);

export const cachedShopCategoriesServer = unstable_cache(
  () => listShopCategories(publicClient()),
  ["shop-categories"],
  opts,
);

export const cachedCategoriesServer = unstable_cache(() => listCategories(publicClient()), ["all-categories"], opts);

export const cachedSettingsServer = unstable_cache(() => getPlatformSettings(publicClient()), ["platform-settings"], opts);
