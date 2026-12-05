"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, ShoppingCart } from "lucide-react";
import { addToWishlist, listWishlist, removeFromWishlist, addToCart } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { trackEvent } from "@/lib/meta-pixel";
import { supabase } from "@/lib/supabase";
import { ensureCustomerId } from "@/lib/ensure-customer-id";

function useWishlistIds() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["wishlist-ids", user?.id],
    queryFn: async () => (await listWishlist(supabase)).map((w) => w.product_id),
    enabled: !!user,
  });
}

export function WishlistHeart({ productId }: { productId: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: ids } = useWishlistIds();
  const saved = ids?.includes(productId) ?? false;

  const toggle = useMutation({
    mutationFn: async () => {
      const customerId = await ensureCustomerId(user);
      if (saved) await removeFromWishlist(supabase, customerId, productId);
      else await addToWishlist(supabase, customerId, productId);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["wishlist-ids"] }),
  });

  return (
    <button
      type="button"
      aria-label={saved ? "Remove from wishlist" : "Add to wishlist"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle.mutate();
      }}
      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow-sm"
    >
      <Heart
        className="h-4 w-4"
        strokeWidth={2}
        style={saved ? { color: "var(--color-accent)", fill: "var(--color-accent)" } : { color: "var(--color-primary)" }}
      />
    </button>
  );
}

/** Adds the given variant (or the base product when variantId is null). */
export function AddToCartButton({
  productId,
  variantId,
  outOfStock,
  name,
  price,
  text = false,
  className,
}: {
  productId: string;
  /** a plain text link instead of the green button */
  text?: boolean;
  /** a button styled by the caller */
  className?: string;
  variantId: string | null;
  outOfStock: boolean;
  /** For the Meta Pixel AddToCart event. */
  name?: string;
  price?: number;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const add = useMutation({
    mutationFn: async () => {
      const customerId = await ensureCustomerId(user);
      return addToCart(supabase, customerId, productId, variantId, 1);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      trackEvent("AddToCart", {
        content_ids: [productId],
        content_name: name,
        content_type: "product",
        value: price,
        num_items: 1,
        currency: "PKR",
      });
    },
  });

  if (text || className) {
    return (
      <button
        type="button"
        disabled={outOfStock || add.isPending}
        onClick={() => add.mutate()}
        className={className ?? "min-h-8 text-[13px] font-bold text-primary disabled:text-muted"}
      >
        {outOfStock ? "Out of stock" : add.isSuccess ? "Added" : add.isPending ? "Adding…" : "Add to cart"}
      </button>
    );
  }

  const base =
    "flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] px-2 py-2.5 text-[12.5px] font-bold sm:gap-2 sm:px-3 sm:text-[14px] disabled:opacity-60";

  if (outOfStock) {
    return (
      <button type="button" disabled className={`${base} bg-[#9DBFB0] text-white`}>
        Out of stock
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={add.isPending}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        add.mutate();
      }}
      className={`${base} bg-[#1F6B4F] text-white`}
    >
      <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
      {add.isSuccess ? "Added" : add.isPending ? "Adding…" : "Add to cart"}
    </button>
  );
}
