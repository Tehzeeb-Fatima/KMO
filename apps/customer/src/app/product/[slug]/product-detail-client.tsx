"use client";

import { cachedPromotions } from "@/lib/cached-public";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, Link2, Share2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getProductBySlug,
  addToCart,
  listProductReviews,
  createReview,
  isWishlisted,
  addToWishlist,
  removeFromWishlist,
  listProductQuestions,
  askProductQuestion,
  listActivePromotions,
  toPricingPromotions,
  type ProductShade,
} from "@kmo/shared/api";
import {
  bestPromotionForProduct,
  cardPricing, cardStats,
  cdnImage,
  cdnMedia,
  familyKey,
  findVariant,
  isColourOption,
  photoOptionName,
  mainImageUrl,
  optionGroups,
  shadeName,
  uniqueByName,
  variantOptions,
} from "@kmo/shared/lib";
import { usePhotoSwatches } from "@/lib/use-photo-swatches";
import { Breadcrumbs, Button, ProductCard, SaleTagBadge } from "@kmo/shared/ui";
import { useAuth } from "@kmo/shared/auth";
import { supabase } from "@/lib/supabase";
import { ensureCustomerId } from "@/lib/ensure-customer-id";
import { trackEvent } from "@/lib/meta-pixel";
import { useLanguage } from "@/lib/i18n/language-context";
import { ProductPageSkeleton } from "@/components/page-loader";
import { cachedProducts } from "@/lib/cached-products";

// Product Q&A is switched off for now; set to true to bring it back.
const SHOW_QUESTIONS = false;

export default function ProductDetailClient({
  initialProduct,
  shades = [],
}: {
  /** Fetched on the server so the first HTML already holds the product (for Google). */
  initialProduct?: Awaited<ReturnType<typeof getProductBySlug>>;
  /** The same design in other shades, each its own product. */
  shades?: ProductShade[];
}) {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { t, locale } = useLanguage();

  const { data: product, isLoading } = useQuery({
    queryKey: ["product", params.slug],
    queryFn: () => getProductBySlug(supabase, params.slug),
    initialData: initialProduct,
  });

  const { data: activePromotions } = useQuery({
    queryKey: ["active-promotions-pdp"],
    queryFn: () => cachedPromotions(100),
  });

  // [["Colour", ["Ivory","Mint"]], ["Size", ["M","L"]]] — a row can hold one
  // option or a colour/size combination, see variant-options.
  const variantGroups = useMemo(() => (product ? optionGroups(product.product_variants) : []), [product]);
  const swatchFor = usePhotoSwatches(
    variantGroups.filter(([name]) => isColourOption(name)).flatMap(([, values]) => values),
    product?.product_variants ?? [],
    product?.product_images ?? [],
  );

  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [qty, setQty] = useState(1);
  const [activeImage, setActiveImage] = useState(0);

  // ?colour=White (from a colour search) opens the product on that colour.
  const searchParams = useSearchParams();
  const colourParam = searchParams.get("colour");
  useEffect(() => {
    if (!colourParam) return;
    const group = variantGroups.find(([name]) => name === photoOptionName(variantGroups));
    const value = group?.[1].find((v) => v.toLowerCase() === colourParam.toLowerCase());
    if (group && value) setSelectedOptions((prev) => (prev[group[0]] ? prev : { ...prev, [group[0]]: value }));
  }, [colourParam, variantGroups]);

  /** The variant row for the colour the shopper picked, if any — media can be
   *  tied to it so the product imagery changes with the colour. */
  // the option photos follow: Design when there is one, else Colour
  const colourOption = photoOptionName(variantGroups);
  const selectedColour = colourOption ? (selectedOptions[colourOption] ?? null) : null;
  /** Every variant row of the picked colour: a photo tied to any of them
   *  belongs to that colour (combination rows share their colour's photos). */
  const selectedColourVariantIds = useMemo(() => {
    if (!product || !colourOption || !selectedColour) return [] as string[];
    return product.product_variants
      .filter((v) => variantOptions(v)[colourOption] === selectedColour)
      .map((v) => v.id);
  }, [product, colourOption, selectedColour]);

  // A colour change swaps the photo set, so the old index may not exist.
  useEffect(() => {
    setActiveImage(0);
  }, [selectedColour]);

  /** Starts loading a design/colour's photo as soon as the shopper points at it, so the swap is instant. */
  const preloadOptionPhoto = (optionName: string, value: string) => {
    if (!product || optionName !== colourOption) return;
    const ids = product.product_variants.filter((v) => variantOptions(v)[optionName] === value).map((v) => v.id);
    const photo = product.product_images
      .filter((i) => i.variant_id && ids.includes(i.variant_id))
      .sort((a, b) => a.sort_order - b.sort_order)[0];
    if (photo) new window.Image().src = cdnImage(photo.url, 1000);
  };

  const selectedVariant = useMemo(
    () => (product && product.product_variants.length ? findVariant(product.product_variants, selectedOptions) : null),
    [product, selectedOptions],
  );
  // With options, every one must be picked before adding to the cart.
  const missingOption = variantGroups.find(([name]) => !selectedOptions[name])?.[0] ?? null;

  const addMutation = useMutation({
    mutationFn: async () => {
      if (!product) throw new Error("Not ready");
      const customerId = await ensureCustomerId(user);
      return addToCart(supabase, customerId, product.id, selectedVariant?.id ?? null, qty);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      if (product) {
        const unitPrice = Number(selectedVariant?.price_override ?? product.price);
        trackEvent("AddToCart", {
          content_ids: [product.id],
          content_name: product.name,
          content_type: "product",
          value: unitPrice * qty,
          num_items: qty,
          currency: "PKR",
        });
      }
    },
  });

  // Meta Pixel: one ViewContent per product opened
  useEffect(() => {
    if (!product) return;
    trackEvent("ViewContent", {
      content_ids: [product.id],
      content_name: product.name,
      content_type: "product",
      value: Number(product.price),
      currency: "PKR",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

  const { data: wishlisted } = useQuery({
    queryKey: ["wishlisted", product?.id, user?.id],
    queryFn: () => isWishlisted(supabase, user!.id, product!.id),
    enabled: !!user && !!product,
  });

  const wishlistMutation = useMutation({
    mutationFn: async () => {
      if (!product) throw new Error("Not ready");
      const customerId = await ensureCustomerId(user);
      return wishlisted
        ? removeFromWishlist(supabase, customerId, product.id)
        : addToWishlist(supabase, customerId, product.id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wishlisted", product?.id, user?.id] });
      queryClient.invalidateQueries({ queryKey: ["wishlist"] });
    },
  });

  const { data: reviews } = useQuery({
    queryKey: ["reviews", product?.id],
    queryFn: () => listProductReviews(supabase, product!.id),
    enabled: !!product,
  });

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewBody, setReviewBody] = useState("");
  const reviewMutation = useMutation({
    mutationFn: () => {
      if (!user || !product) throw new Error("Not ready");
      return createReview(supabase, {
        product_id: product.id,
        customer_id: user.id,
        rating: reviewRating,
        body: reviewBody,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reviews", product?.id] });
      setReviewBody("");
    },
  });

  const { data: questions } = useQuery({
    queryKey: ["questions", product?.id],
    queryFn: () => listProductQuestions(supabase, product!.id),
    enabled: !!product,
  });

  const [questionDraft, setQuestionDraft] = useState("");
  const questionMutation = useMutation({
    mutationFn: async () => {
      if (!product) throw new Error("Not ready");
      const customerId = await ensureCustomerId(user);
      return askProductQuestion(supabase, product.id, customerId, questionDraft);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["questions", product?.id] });
      setQuestionDraft("");
    },
  });

  const { data: moreFromVendor } = useQuery({
    queryKey: ["more-from-vendor", product?.vendors?.id, product?.id],
    queryFn: async () =>
      // this design's other shades have their own row
      (await cachedProducts({ vendorId: product!.vendors!.id, limit: 6, diverse: true }))
        .filter((p) => familyKey(p) !== familyKey(product!))
        .slice(0, 5),
    enabled: !!product?.vendors,
  });

  // Suggested = other vendors first, so it never repeats "More from this
  // vendor": same sub-category, then the wider main category, and only then
  // this vendor's products that aren't already shown above.
  const { data: suggested } = useQuery({
    queryKey: ["suggested-products", product?.id, moreFromVendor?.map((p) => p.id).join(",")],
    queryFn: async () => {
      const shown = new Set([product!.id, ...(moreFromVendor ?? []).map((p) => p.id)]);
      const { data: cat } = await supabase
        .from("categories")
        .select("parent_id")
        .eq("id", product!.category_id!)
        .maybeSingle();
      const pools = await Promise.all([
        cachedProducts({ categoryId: product!.category_id ?? undefined, limit: 40 }),
        cat?.parent_id ? cachedProducts({ categoryId: cat.parent_id, limit: 60 }) : Promise.resolve([]),
      ]);
      const all = uniqueByName([...pools[0], ...pools[1]]).filter((p) => !shown.has(p.id));
      const others = all.filter((p) => p.vendor_id !== product!.vendor_id);
      const same = all.filter((p) => p.vendor_id === product!.vendor_id);
      return [...others, ...same].slice(0, 5);
    },
    enabled: !!product?.category_id && (!product?.vendors || !!moreFromVendor),
  });

  if (isLoading) {
    return <ProductPageSkeleton />;
  }

  if (!product) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
        <h1 className="text-xl font-bold text-ink">{t.product.notFound}</h1>
        <p className="mt-2 text-[15.5px] text-muted">{t.product.notFoundHint}</p>
      </div>
    );
  }

  // Before a colour is picked every photo shows (shared first, then each
  // colour's); picking a colour narrows it to that colour's photos.
  const allImages = product.product_images.slice().sort((a, b) => a.sort_order - b.sort_order);
  const colourImages = selectedColourVariantIds.length
    ? allImages.filter((i) => i.variant_id && selectedColourVariantIds.includes(i.variant_id))
    : [];
  const sharedImages = allImages.filter((i) => i.variant_id === null);
  const images = colourImages.length > 0 ? colourImages : selectedColour && sharedImages.length > 0 ? sharedImages : allImages;
  const stock = selectedVariant ? selectedVariant.stock_quantity : product.stock_quantity;
  // null stock = the vendor doesn't track it, so it's always available
  const outOfStock = stock !== null && stock <= 0;
  const listPrice = selectedVariant?.price_override ?? product.price;
  // Urdu description when the site is in Urdu and the product has one.
  const shownDescription = (locale === "ur" && product.description_ur) || product.description;

  // An active admin promotion targeting this exact product is the single
  // source of truth for the discount shown — it's what checkout will
  // actually charge. It takes priority over the vendor's own compare_at_price
  // ("was" price) so the two can never disagree or silently stack.
  const pricingPromotions = toPricingPromotions(activePromotions ?? []);
  const promoMatch = bestPromotionForProduct(
    {
      id: product.id,
      vendorId: product.vendor_id,
      categoryId: product.category_id,
    },
    listPrice,
    pricingPromotions,
  );

  const price = promoMatch.promotion ? promoMatch.discountedPrice : listPrice;
  const wasPrice = promoMatch.promotion
    ? listPrice
    : product.compare_at_price && product.compare_at_price > listPrice
      ? product.compare_at_price
      : null;
  const discountPct = promoMatch.promotion
    ? promoMatch.percentOff
    : product.compare_at_price && product.compare_at_price > listPrice
      ? Math.round(((product.compare_at_price - listPrice) / product.compare_at_price) * 100)
      : null;

  const reviewCount = reviews?.length ?? 0;
  const reviewAverage =
    reviewCount > 0 ? (reviews ?? []).reduce((s, r) => s + r.rating, 0) / reviewCount : 0;
  const reviewBars = [5, 4, 3, 2, 1].map((stars) => {
    const n = (reviews ?? []).filter((r) => r.rating === stars).length;
    return { stars, pct: reviewCount > 0 ? Math.round((n / reviewCount) * 100) : 0 };
  });

  return (
    <div className="mx-auto w-full max-w-[1358px] px-4 py-6 sm:px-6 lg:px-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Product",
            name: product.name,
            description: product.description ?? undefined,
            sku: product.sku ?? undefined,
            brand: { "@type": "Brand", name: product.brand || product.vendors?.store_name || "Karachi Mart Online" },
            image: images.map((img) => img.url),
            // Real customer reviews only: Google's rules forbid ratings that
            // shoppers didn't give, so the admin's starting rating stays out.
            aggregateRating:
              product.review_count > 0
                ? {
                    "@type": "AggregateRating",
                    ratingValue: Math.round((product.review_sum / product.review_count) * 10) / 10,
                    reviewCount: product.review_count,
                  }
                : undefined,
            offers: {
              "@type": "Offer",
              price,
              priceCurrency: "PKR",
              itemCondition: "https://schema.org/NewCondition",
              availability:
                !outOfStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
              url: `https://karachimartonline.com/product/${product.slug}`,
              seller: { "@type": "Organization", name: product.vendors?.store_name ?? "Karachi Mart Online" },
              areaServed: "PK",
              // Matches the help page: all of Pakistan, 3 to 5 working days.
              shippingDetails: {
                "@type": "OfferShippingDetails",
                shippingDestination: { "@type": "DefinedRegion", addressCountry: "PK" },
                deliveryTime: {
                  "@type": "ShippingDeliveryTime",
                  transitTime: { "@type": "QuantitativeValue", minValue: 3, maxValue: 5, unitCode: "DAY" },
                },
              },
            },
          }),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { name: "Home", url: "https://karachimartonline.com" },
              ...(product.vendors
                ? [
                    { name: "Stores", url: "https://karachimartonline.com/vendors" },
                    {
                      name: product.vendors.store_name,
                      url: `https://karachimartonline.com/store/${product.vendors.slug}`,
                    },
                  ]
                : []),
              { name: product.name, url: `https://karachimartonline.com/product/${product.slug}` },
            ].map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: it.url })),
          }),
        }}
      />
      <Breadcrumbs
        LinkComponent={Link}
        className="mb-4 hidden sm:block"
        items={[
          { label: t.common.home, href: "/" },
          ...(product.vendors
            ? [
                { label: t.vendorsPage.title, href: "/vendors" },
                {
                  label: product.vendors.store_name,
                  href: `/store/${product.vendors.slug}`,
                },
              ]
            : []),
          { label: product.name },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[420px_minmax(0,1fr)] lg:items-start lg:gap-[26px] xl:grid-cols-[460px_minmax(0,1fr)_316px]">
        {/* gallery: stays in view on laptops while the details scroll */}
        <div className="lg:sticky lg:top-4">
          <div className="relative aspect-square w-full overflow-hidden rounded-[10px] border border-border bg-surface">
            <SmoothPhoto
              url={images[activeImage] ? cdnImage(images[activeImage].url, 1000) : null}
              original={images[activeImage]?.url ?? null}
              alt={product.name}
            />
            {images.length > 1 ? (
              <>
                <button
                  type="button"
                  aria-label="Previous image"
                  onClick={() => setActiveImage((i) => (i - 1 + images.length) % images.length)}
                  className="absolute left-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow hover:bg-white"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next image"
                  onClick={() => setActiveImage((i) => (i + 1) % images.length)}
                  className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow hover:bg-white"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
                <span className="absolute bottom-2.5 right-2.5 rounded-full bg-black/55 px-2.5 py-1 text-[12.5px] font-semibold text-white">
                  {activeImage + 1} / {images.length}
                </span>
              </>
            ) : null}
          </div>
          {images.length > 1 ? (
            <div className="mt-2.5 flex flex-wrap gap-2 sm:gap-[10px]">
              {images.map((img, i) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImage(i)}
                  className="h-14 w-14 shrink-0 rounded-lg sm:h-20 sm:w-20"
                  style={{
                    border: i === activeImage ? "2px solid var(--color-accent)" : "2px solid transparent",
                  }}
                >
                  <FallbackImg
                    src={cdnImage(img.url, 200)}
                    original={img.url}
                    alt={`${product.name} – photo ${i + 1}`}
                    className="h-full w-full rounded-md object-cover"
                  />
                </button>
              ))}
            </div>
          ) : null}
          {product.video_url ? <ProductVideo url={product.video_url} /> : null}
        </div>

        {/* info */}
        <div className="flex flex-col gap-4 rounded-[10px] border border-border bg-surface p-6">
          {product.vendors ? (
            <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-muted-table">
              {product.vendors.store_name}
            </p>
          ) : null}
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-2xl font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[27px]">
              {product.name}
            </h1>
            <ShareMenu slug={product.slug} name={product.name} colour={selectedColour} />
          </div>
          {product.brand ? (
            <p className="text-[15.5px] text-muted">
              {t.product.brand} <span className="font-semibold text-ink-dark">{product.brand}</span>
            </p>
          ) : null}

          <div className="flex flex-wrap items-baseline gap-2 border-t border-[#F1EAE6] pt-4">
            <span className="text-[28px] font-extrabold tracking-[-0.035em] text-primary sm:text-[34px]">
              Rs. {price.toLocaleString()}
            </span>
            {wasPrice ? (
              <span className="text-[15.5px] font-semibold text-ink-dark line-through decoration-danger decoration-2">
                Rs. {wasPrice.toLocaleString()}
              </span>
            ) : null}
            {promoMatch.promotion?.badge_text ? (
              <span className="rounded-full bg-accent px-2.5 py-1 text-[15px] font-bold text-white">
                {promoMatch.promotion.badge_text}
              </span>
            ) : discountPct ? (
              <>
                <span className="rounded-full bg-accent px-2.5 py-1 text-[15px] font-bold text-white">
                  -{discountPct}%
                </span>
                <SaleTagBadge className="rounded-full bg-primary px-2.5 py-1 text-[13px] font-bold text-white" />
              </>
            ) : null}
            {product.sold_badge ? (
              <span className="rounded-full bg-ink-dark px-2.5 py-1 text-[13px] font-bold text-white">
                🔥 {product.sold_badge.toLocaleString()} sold
              </span>
            ) : null}
            <span className="rounded-full bg-primary-tint px-2.5 py-1 font-mono text-[11.5px] tracking-[0.1em] text-primary">
              {t.product.codAvailableBadge}
            </span>
          </div>

          <p className="text-[15.5px] font-semibold" style={{ color: !outOfStock ? "var(--color-success)" : "var(--color-danger)" }}>
            {outOfStock
              ? t.product.outOfStock
              : stock === null
                ? t.product.inStock
                : `${t.product.inStock} (${stock} ${t.product.available})`}
          </p>

          {variantGroups.map(([optionName, allValues]) => {
            // After a design is picked, only its own colours show.
            const designPicked = colourOption !== null && optionName !== colourOption && !!selectedOptions[colourOption];
            const values = designPicked
              ? allValues.filter((value) =>
                  product.product_variants.some((v) => {
                    const o = variantOptions(v);
                    return o[optionName] === value && o[colourOption] === selectedOptions[colourOption];
                  }),
                )
              : allValues;
            const waitForDesign =
              colourOption !== null && optionName !== colourOption && !selectedOptions[colourOption] && variantGroups.some(([n]) => n === colourOption && !isColourOption(n));
            return (
            <div key={optionName} className="flex flex-col gap-2">
              <span className="text-[15px] text-muted">
                {optionName}:{" "}
                <strong className="font-bold text-ink-dark">
                  {selectedOptions[optionName] ?? t.product.select}
                </strong>
              </span>
              {waitForDesign ? null : (
              <div className="flex flex-wrap gap-2">
                {values.map((value) => {
                  const selected = selectedOptions[optionName] === value;
                  const isColor = isColourOption(optionName);
                  // Many shades: round swatches only (the name shows above), so the page stays short.
                  const compact = isColor && values.length > 12;
                  // Grey out a value no variant offers with the other picks.
                  const offered = product.product_variants.some((v) => {
                    const opts = variantOptions(v);
                    return (
                      opts[optionName] === value &&
                      Object.entries(selectedOptions).every(([n, val]) => n === optionName || !(n in opts) || opts[n] === val)
                    );
                  });
                  return (
                    <button
                      key={value}
                      type="button"
                      onPointerEnter={() => preloadOptionPhoto(optionName, value)}
                      onPointerDown={() => preloadOptionPhoto(optionName, value)}
                      onClick={() =>
                        setSelectedOptions((prev) => {
                          const next = { ...prev, [optionName]: value };
                          // drop other picks this choice doesn't come with
                          for (const n of Object.keys(next)) {
                            if (n === optionName) continue;
                            const ok = product.product_variants.some((v) => {
                              const o = variantOptions(v);
                              return o[optionName] === value && (!(n in o) || o[n] === next[n]);
                            });
                            if (!ok) delete next[n];
                          }
                          return next;
                        })
                      }
                      title={compact ? value : undefined}
                      aria-label={compact ? value : undefined}
                      className={
                        compact
                          ? "h-9 w-9 rounded-full p-[3px]"
                          : isColor
                          ? "flex items-center gap-1.5 rounded-full py-1.5 pl-1.5 pr-3.5 text-[15px] font-bold"
                          : "min-w-[52px] rounded-full px-3.5 py-2.5 text-[15px] font-bold"
                      }
                      style={
                        compact
                          ? {
                              background: "#fff",
                              border: selected ? "2.5px solid var(--color-accent)" : "1.5px solid var(--color-border)",
                              opacity: offered ? 1 : 0.4,
                            }
                          : selected
                          ? { background: "var(--color-accent)", color: "#fff" }
                          : {
                              background: "#fff",
                              border: "1.5px solid var(--color-border)",
                              color: "var(--color-ink-secondary)",
                              opacity: offered ? 1 : 0.4,
                            }
                      }
                    >
                      {compact ? (
                        <span
                          className="block h-full w-full rounded-full border border-black/10"
                          style={{ background: swatchFor(value) }}
                        />
                      ) : isColor ? (
                        <span
                          className="h-4 w-4 shrink-0 rounded-full border border-black/10"
                          style={{ background: swatchFor(value) }}
                        />
                      ) : null}
                      {compact ? null : value}
                    </button>
                  );
                })}
              </div>
              )}
            </div>
          );
          })}

          <div className="flex items-center gap-3">
            <div className="flex items-center overflow-hidden rounded-full border border-border">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="px-3.5 py-2 text-primary"
              >
                −
              </button>
              <span className="min-w-[34px] text-center text-[15.5px] font-bold">{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(stock || 10, q + 1))}
                className="px-3.5 py-2 text-primary"
              >
                +
              </button>
            </div>
          </div>

          {missingOption && !outOfStock ? (
            <p className="-mb-1 text-[14px] font-semibold text-accent">
              {t.product.select} {missingOption}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              className="min-w-0 flex-1 basis-[calc(50%-38px)] sm:basis-auto"
              disabled={outOfStock || !!missingOption || addMutation.isPending}
              onClick={() => addMutation.mutate()}
            >
              {addMutation.isPending ? t.product.adding : t.common.addToCart}
            </Button>
            <Button
              variant="primary"
              className="min-w-0 flex-1 basis-[calc(50%-38px)] sm:basis-auto"
              disabled={outOfStock || !!missingOption}
              onClick={() =>
                addMutation.mutate(undefined, {
                  onSuccess: () => router.push("/cart"),
                })
              }
            >
              {t.product.buyNow}
            </Button>
            <button
              type="button"
              onClick={() => wishlistMutation.mutate()}
              className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border text-2xl leading-none"
              style={{ color: "var(--color-accent)" }}
              aria-label="Toggle wishlist"
            >
              {wishlisted ? "♥" : "♡"}
            </button>
          </div>
        </div>

        {/* sidebar: sits under the other two on laptops, beside them on wide screens */}
        <div className="flex flex-col gap-4 lg:col-span-2 xl:col-span-1">
          <div className="rounded-[10px] border border-border bg-surface p-5">
            <p className="mb-3 font-mono text-[12.5px] uppercase tracking-[0.14em] text-muted-table">
              {t.product.deliveryPayment}
            </p>
            <div className="flex flex-col gap-3">
              {[
                { label: t.product.karachiDays, sub: undefined },
                { label: t.product.codLabel, sub: t.product.codLabelSub },
                { label: t.product.returns7day, sub: t.product.returns7daySub },
              ].map((row) => (
                <div key={row.label} className="flex gap-2.5">
                  <span className="mt-[6px] h-[7px] w-[7px] shrink-0 rounded-full bg-accent" />
                  <div>
                    <p className="text-[15px] font-bold text-ink-dark">{row.label}</p>
                    {row.sub ? <p className="text-[13px] leading-[1.4] text-muted">{row.sub}</p> : null}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {product.vendors ? (
            <div className="rounded-[10px] border border-border bg-surface p-5">
              <p className="mb-3 font-mono text-[12.5px] uppercase tracking-[0.14em] text-muted-table">
                {t.product.soldBy}
              </p>
              <div className="flex items-center gap-3">
                <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[10px] bg-primary text-[15.5px] font-bold text-white">
                  {product.vendors.store_name.charAt(0)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[15.5px] font-bold text-ink-dark">
                    {product.vendors.store_name}
                  </p>
                  {reviewCount > 0 ? (
                    <p className="text-[13.5px] text-muted">
                      <span className="font-bold text-accent">★ {reviewAverage.toFixed(1)}</span>
                      {" · "}
                      {reviewCount} {t.product.ratingsWord}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <Link
                  href={`/store/${product.vendors.slug}`}
                  className="flex-1 rounded-lg border border-border px-4 py-[11px] text-center text-[15.5px] font-bold text-primary"
                >
                  {t.product.visitStore}
                </Link>
                {SHOW_QUESTIONS ? (
                <a
                  href="#ask-a-question"
                  className="flex-1 rounded-lg border border-border px-4 py-[11px] text-center text-[15.5px] font-bold text-primary"
                >
                  {t.product.askQuestion}
                </a>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* the same design in other shades, each its own product */}
      {shades.length > 0 ? (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-bold text-ink">{t.product.moreShades}</h2>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {shades.map((s) => (
              <Link key={s.id} href={`/product/${s.slug}`} prefetch={false} title={s.name} className="w-[104px] shrink-0 sm:w-[124px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={cdnImage(s.imageUrl, 260)}
                  alt={s.name}
                  loading="lazy"
                  className="aspect-square w-full rounded-lg border border-border bg-surface object-cover"
                />
                <span className="mt-1.5 line-clamp-2 block text-[13.5px] leading-[1.35] text-ink-dark">{shadeName(s.name)}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* description: full width under the buy area so the columns above stay short */}
      {shownDescription || (product.tags && product.tags.length > 0) ? (
        <div className="mt-8 rounded-[10px] border border-border bg-surface p-6">
          {shownDescription ? (
            <>
              <h2 className="mb-2 text-lg font-bold text-ink">{t.product.description}</h2>
              <p className="max-w-[900px] whitespace-pre-line break-words text-[15.5px] leading-[1.75] text-ink-dark">
                {shownDescription}
              </p>
            </>
          ) : null}
          {product.tags && product.tags.length > 0 ? (
            <div className={`flex flex-wrap gap-2 ${shownDescription ? "mt-4" : ""}`}>
              {product.tags.map((tag) => (
                <span key={tag} className="rounded-full bg-surface-alt px-3 py-1 text-[13.5px] font-medium text-muted">
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* reviews */}
      <div className="mt-8 rounded-[10px] border border-border bg-surface p-6">
        <h2 className="text-lg font-bold text-ink">
          {t.product.reviews} {reviewCount > 0 ? `(${reviewCount})` : ""}
        </h2>

        <div
          className={`mt-5 grid gap-6 ${reviewCount > 0 ? "lg:grid-cols-[240px_minmax(0,1fr)]" : "max-w-[560px]"}`}
        >
          <div>
            {reviewCount > 0 ? (
              <>
                <p className="text-[42px] font-extrabold tracking-[-0.04em] text-primary">
                  {reviewAverage.toFixed(1)}
                </p>
                <p className="tracking-[0.1em] text-accent">
                  {"★".repeat(Math.round(reviewAverage))}
                </p>
                <p className="mt-1 text-[14px] text-muted">{reviewCount} {t.product.reviewsWord}</p>
                <div className="mt-4 flex flex-col gap-1.5">
                  {reviewBars.map((b) => (
                    <div key={b.stars} className="flex items-center gap-2 text-[13.5px]">
                      <span className="w-8 shrink-0 text-muted">{b.stars}★</span>
                      <div className="h-1.5 flex-1 rounded-full bg-surface-alt">
                        <div className="h-1.5 rounded-full bg-accent" style={{ width: `${b.pct}%` }} />
                      </div>
                      <span className="w-10 shrink-0 text-right text-muted">{b.pct}%</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-[15.5px] text-muted">
                {t.product.noReviewsYet} {t.product.beFirstReview}
              </p>
            )}

            {user ? (
              <div className="mt-5 flex flex-col gap-2.5 rounded-lg bg-surface-alt p-4">
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setReviewRating(n)}
                      className="text-xl"
                      style={{ color: n <= reviewRating ? "var(--color-accent)" : "var(--color-border)" }}
                    >
                      ★
                    </button>
                  ))}
                </div>
                <textarea
                  placeholder={t.product.shareExperience}
                  value={reviewBody}
                  onChange={(e) => setReviewBody(e.target.value)}
                  rows={3}
                  className="w-full resize-y rounded-lg border border-border bg-surface px-3 py-2 text-[15.5px] outline-none focus:border-primary-light"
                />
                <Button
                  variant="secondary"
                  className="w-fit"
                  disabled={!reviewBody.trim() || reviewMutation.isPending}
                  onClick={() => reviewMutation.mutate()}
                >
                  {reviewMutation.isPending ? t.product.submitting : t.product.writeReview}
                </Button>
                {reviewMutation.isSuccess ? (
                  <p className="text-[14px] font-semibold text-success">{t.product.reviewPending}</p>
                ) : null}
              </div>
            ) : null}
          </div>

          {reviews && reviews.length > 0 ? (
            <div className="flex flex-col gap-4">
              {reviews.map((r) => (
                <div key={r.id} className="border-t border-[#F1EAE6] pt-4 first:border-t-0 first:pt-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[15.5px] font-bold text-ink-dark">
                      {r.reviewer_name ?? r.profiles?.full_name ?? "Customer"}
                    </span>
                    <span className="text-[13.5px] text-accent">{"★".repeat(r.rating)}</span>
                  </div>
                  {r.body ? <p className="mt-1 text-[15.5px] text-ink-dark">{r.body}</p> : null}
                  {r.vendor_reply ? (
                    <div className="mt-2 rounded-lg bg-primary-tint p-2.5 text-[13.5px] text-primary">
                      <strong className="font-bold">{t.product.vendorReply}</strong> {r.vendor_reply}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* questions: hidden for now (SHOW_QUESTIONS), kept for future use */}
      {SHOW_QUESTIONS ? (
      <div id="ask-a-question" className="mt-8 rounded-[10px] border border-border bg-surface p-6">
        <div className="rounded-[10px] border border-[#EFCBBB] bg-accent-tint p-5">
          <p className="text-[16.5px] font-bold text-ink">{t.product.askQuestion}</p>
          <p className="mt-1 text-[14px] text-muted">
            {product.vendors?.store_name ?? t.product.theVendor} {t.product.vendorRepliesWithin}
          </p>
          <div className="mt-3.5 flex flex-col gap-2 sm:flex-row">
            <input
              placeholder={t.product.questionPlaceholder}
              value={questionDraft}
              onChange={(e) => setQuestionDraft(e.target.value)}
              className="flex-1 rounded-full border border-border bg-white px-4 py-2.5 text-[15.5px] outline-none focus:border-primary-light"
            />
            <button
              type="button"
              disabled={!questionDraft.trim() || questionMutation.isPending}
              onClick={() => questionMutation.mutate()}
              className="rounded-full bg-accent px-5 py-2.5 text-[15.5px] font-bold text-white disabled:opacity-60"
            >
              {questionMutation.isPending ? t.product.sending : t.product.submitQuestion}
            </button>
          </div>
        </div>

        <div className="mt-5">
          <p className="text-[16.5px] font-bold text-ink">
            {questions && questions.length > 0
              ? `${questions.length} ${t.product.answeredQuestions}`
              : t.product.noQuestionsYet}
          </p>
          <div className="mt-3 flex flex-col gap-3.5">
            {questions?.map((q) => (
              <div key={q.id} className="border-t border-[#F1EAE6] pt-3.5 first:border-t-0 first:pt-0">
                <p className="text-[15.5px] text-ink-dark">
                  <span className="font-mono font-bold text-primary">Q:</span> {q.question}
                </p>
                {q.answer ? (
                  <p className="mt-1.5 text-[15.5px] text-ink-dark">
                    <span className="font-mono font-bold text-accent">A:</span> {q.answer}
                  </p>
                ) : (
                  <p className="mt-1.5 text-[13.5px] text-muted">{t.product.awaitingReply}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      ) : null}

      {/* more from this vendor */}
      {moreFromVendor && moreFromVendor.length > 0 ? (
        <div className="mt-8">
          <h2 className="mb-4 text-lg font-bold text-ink">{t.product.moreFromVendor}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {moreFromVendor
              .filter((p) => p.id !== product.id)
              .slice(0, 5)
              .map((p) => {
                const cp = cardPricing(
                  { id: p.id, vendorId: p.vendor_id, categoryId: p.category_id, price: p.price, compareAtPrice: p.compare_at_price },
                  pricingPromotions,
                );
                return (
                  <ProductCard
                    key={p.id}
                    href={`/product/${p.slug}`}
                    LinkComponent={Link}
                    imageUrl={mainImageUrl(p.product_images)}
                    name={p.name}
                    price={cp.price}
                    compareAtPrice={cp.compareAtPrice}
                    {...cardStats(p)}
                    promoLabel={cp.badgeText}
                    cod={false}
                  />
                );
              })}
          </div>
        </div>
      ) : null}

      {/* suggested products */}
      {suggested && suggested.length > 0 ? (
        <div className="mt-8">
          <h2 className="mb-4 text-lg font-bold text-ink">{t.product.suggestedProducts}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {suggested
              .filter((p) => p.id !== product.id)
              .slice(0, 5)
              .map((p) => {
                const cp = cardPricing(
                  { id: p.id, vendorId: p.vendor_id, categoryId: p.category_id, price: p.price, compareAtPrice: p.compare_at_price },
                  pricingPromotions,
                );
                return (
                  <ProductCard
                    key={p.id}
                    href={`/product/${p.slug}`}
                    LinkComponent={Link}
                    imageUrl={mainImageUrl(p.product_images)}
                    vendorName={p.vendors?.store_name}
                    name={p.name}
                    price={cp.price}
                    compareAtPrice={cp.compareAtPrice}
                    {...cardStats(p)}
                    promoLabel={cp.badgeText}
                  />
                );
              })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Loads the video only when the shopper asks for it, to save their data. */
function ShareMenu({ slug, name, colour }: { slug: string; name: string; colour: string | null }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  // the picked design/colour travels with the link, so it opens on the same one
  const link = () => `${window.location.origin}/product/${slug}${colour ? `?colour=${encodeURIComponent(colour)}` : ""}`;
  const text = `${name} - Karachi Mart Online`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link());
    } catch {
      window.prompt("Copy this link", link());
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function shareClick() {
    // Phones: open the device share sheet (WhatsApp, Instagram, etc.)
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: name, text, url: link() });
        return;
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return;
      }
    }
    setOpen((v) => !v);
  }

  const itemCls =
    "flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left text-[14px] text-ink hover:bg-primary-tint";

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={shareClick}
        aria-label="Share this product"
        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-border text-ink hover:bg-primary-tint"
      >
        <Share2 className="h-[18px] w-[18px]" />
      </button>
      {open ? (
        <>
          <button type="button" aria-label="Close" className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-2 w-48 overflow-hidden rounded-[10px] border border-border bg-surface shadow-lg">
            <a
              className={itemCls}
              href={`https://wa.me/?text=${encodeURIComponent(`${text}
${link()}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
            >
              WhatsApp
            </a>
            <a
              className={itemCls}
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link())}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
            >
              Facebook
            </a>
            <button type="button" className={itemCls} onClick={copyLink}>
              {copied ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
              {copied ? "Link copied" : "Copy link"}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function ProductVideo({ url }: { url: string }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <video src={cdnMedia(url)} controls autoPlay playsInline className="mt-2.5 w-full rounded-[10px] bg-black" />
  ) : (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-[10px] border border-border bg-surface py-3 text-[15.5px] font-bold text-primary"
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-[12.5px] text-white">▶</span>
      Watch video
    </button>
  );
}


/** The main product photo. A new photo loads in the background first, then fades in over the old one. */
function SmoothPhoto({ url, original, alt }: { url: string | null; original: string | null; alt: string }) {
  const [shown, setShown] = useState<string | null>(url);
  useEffect(() => {
    if (!url) {
      setShown(null);
      return;
    }
    if (url === shown) return;
    let cancelled = false;
    const img = new window.Image();
    img.onload = () => {
      if (!cancelled) setShown(url);
    };
    // CDN copy missing: show the original file instead.
    img.onerror = () => {
      if (!cancelled) setShown(original ?? url);
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  if (!shown) {
    return <div className="absolute inset-0" style={{ background: "repeating-linear-gradient(135deg,#F3ECE8 0 10px,#E9DFD9 10px 20px)" }} />;
  }
  return (
    // The whole photo is shown, never cropped, on white.
    // A real <img> so search engines index the photo.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={shown}
      src={shown}
      alt={alt}
      onError={() => {
        if (original && shown !== original) setShown(original);
      }}
      className="kmo-photo-fade absolute inset-0 h-full w-full bg-white object-contain"
    />
  );
}

/** A photo through the CDN that falls back to the original file if the CDN copy fails to load. */
function FallbackImg({ src, original, alt, className }: { src: string; original: string; alt: string; className?: string }) {
  const [url, setUrl] = useState(src);
  useEffect(() => setUrl(src), [src]);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={alt} className={className} onError={() => url !== original && setUrl(original)} />
  );
}
