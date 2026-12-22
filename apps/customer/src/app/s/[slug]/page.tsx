import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { getStore } from "@kmo/shared/api";
import { cdnImage } from "@kmo/shared/lib";
import { StoreView } from "./store-view";

// A dropshipper's own store. Only people with the link see it: it is not
// linked from KMO, and search engines are told to leave it out.

/** Re-read at most once a minute, so a page shared in a busy group doesn't hit the database per view. */
const loadStore = unstable_cache(
  async (slug: string) => {
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false },
    });
    return getStore(supabase, slug);
  },
  ["dropship-store"],
  { revalidate: 60 },
);

/** undefined: the database didn't answer (a failure is not cached). */
async function readStore(slug: string) {
  try {
    return await loadStore(slug.toLowerCase());
  } catch {
    return undefined;
  }
}

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ p?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { p } = await searchParams;
  const store = await readStore(slug);
  if (!store) return { title: "Store", robots: { index: false, follow: false } };
  // A shared product link previews that product in WhatsApp.
  const item = store.items.find((i) => i.id === p);
  const title = item ? `${item.name} – Rs. ${Number(item.price).toLocaleString("en-PK")}` : store.name;
  const image = cdnImage((item ?? store.items[0])?.images[0], 800);
  return {
    title: { absolute: title },
    description: item ? `Order from ${store.name}. Cash on delivery.` : `Shop ${store.name}. Cash on delivery.`,
    robots: { index: false, follow: false },
    openGraph: { title, siteName: store.name, images: image ? [{ url: image }] : undefined },
  };
}

export default async function StorePage({ params }: Props) {
  const { slug } = await params;
  const store = await readStore(slug);
  if (store === null) notFound();
  if (!store) {
    return <p className="mx-auto max-w-md p-8 text-center text-sm text-muted">This store could not load. Please refresh.</p>;
  }
  // Suspense: the store reads ?p= (the product a shared link opens)
  return (
    <Suspense>
      <StoreView store={store} />
    </Suspense>
  );
}
