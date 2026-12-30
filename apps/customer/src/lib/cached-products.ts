import {
  listPublishedProducts,
  listProductCardsPage,
  type ListingCardPage,
  type ProductWithMedia,
} from "@kmo/shared/api";
import { CARDS_PER_PAGE } from "@/lib/listing-page";
import { supabase } from "@/lib/supabase";

type Filter = NonNullable<Parameters<typeof listPublishedProducts>[1]>;

function toParams(filter: Filter): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter).sort(([a], [b]) => a.localeCompare(b))) {
    if (value !== undefined && value !== false && value !== "") params.set(key, String(value));
  }
  return params;
}

async function fromCache<T>(query: string): Promise<T> {
  const res = await fetch(`/api/products?${query}`);
  if (!res.ok) throw new Error("Could not load products.");
  return (await res.json()) as T;
}

/** listPublishedProducts for the storefront, answered from the site's cache. */
export async function cachedProducts(filter: Filter = {}): Promise<ProductWithMedia[]> {
  if (filter.productIds && filter.productIds.length === 0) return [];
  const query = toParams(filter).toString();
  // too long for one address: read directly instead
  if (query.length > 6000) return listPublishedProducts(supabase, filter);
  return fromCache<ProductWithMedia[]>(query);
}

/** One page of a grid, for "Load more". */
export async function cachedCardPage(filter: Filter, offset: number): Promise<ListingCardPage> {
  if (filter.productIds && filter.productIds.length === 0) return { cards: [], total: 0, totalCards: 0 };
  const params = toParams(filter);
  params.set("cards", "true");
  params.set("offset", String(offset));
  const query = params.toString();
  if (query.length > 6000) return listProductCardsPage(supabase, filter, offset, CARDS_PER_PAGE);
  return fromCache<ListingCardPage>(query);
}

/** Where the next page starts, or undefined after the last one. */
export const nextCardOffset = (last: ListingCardPage, all: ListingCardPage[]) =>
  last.cards.length && all.length * CARDS_PER_PAGE < last.totalCards ? all.length * CARDS_PER_PAGE : undefined;

/** All loaded cards; a product added between two pages can push one into both. */
export const loadedCards = (pages: ListingCardPage[] | undefined) =>
  pages && [...new Map(pages.flatMap((page) => page.cards).map((c) => [c.href, c])).values()];
