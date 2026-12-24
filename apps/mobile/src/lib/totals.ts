import { bestPromotionForVendor, type PromotionForPricing } from "@kmo/shared/lib/promotion-pricing";
import { isKarachi, KARACHI_FREE_DELIVERY_MIN } from "@kmo/shared/lib/delivery";

export interface CartLine {
  quantity: number;
  products: { id: string; price: number; vendor_id: string; category_id: string | null; vendors: { store_name: string } | null };
  product_variants: { price_override: number | null } | null;
}
interface Rate { fee: number; free_delivery_threshold: number | null }

const unit = (i: CartLine) => Number(i.product_variants?.price_override ?? i.products.price);
const sum = (l: CartLine[]) => l.reduce((s, i) => s + unit(i) * i.quantity, 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** What an order will cost. Follows the same rules, in the same order, as the
 *  website's checkout and the place_order function, so the total shown here is
 *  the total charged. Change all three together. */
export function orderTotals(o: {
  items: CartLine[];
  promotions: PromotionForPricing[];
  city?: string;
  /** Saved store charges count only while admin allows them. */
  vendorRatesOn?: boolean;
  vendorRates?: Map<string, Rate>;
  defaultRate?: Rate | null;
  founder?: { on: boolean; fee: number; picked: boolean };
  coupon?: { vendor_id: string; discount_type: string; amount: number } | null;
  /** KMO Bazaar Dash code: % off products (after offers/coupon), KMO-funded, needs min_order of products. */
  game?: { percent: number; min_order: number } | null;
  wallet?: number;
}) {
  const subtotal = sum(o.items);
  const byVendor = new Map<string, CartLine[]>();
  for (const i of o.items) byVendor.set(i.products.vendor_id, [...(byVendor.get(i.products.vendor_id) ?? []), i]);

  const karachi = isKarachi(o.city);
  const karachiFree = karachi && subtotal >= KARACHI_FREE_DELIVERY_MIN;
  const feeFor = (r: Rate | null | undefined, vendorSubtotal: number) =>
    !r ? 0 : r.free_delivery_threshold != null && vendorSubtotal >= Number(r.free_delivery_threshold) ? 0 : Number(r.fee);

  let promotion = 0;
  let standardDelivery = 0;
  const withOffer = new Set<string>();
  const stores = [...byVendor].map(([id, lines]) => {
    const vendorSubtotal = sum(lines);
    const own = o.vendorRatesOn ? o.vendorRates?.get(id) : undefined;
    const fee = karachiFree ? 0 : feeFor(own ?? o.defaultRate, vendorSubtotal);
    standardDelivery += fee;
    const best = bestPromotionForVendor(
      id,
      lines.map((i) => ({ productId: i.products.id, vendorId: id, categoryId: i.products.category_id, unitPrice: unit(i), quantity: i.quantity })),
      vendorSubtotal,
      o.promotions,
    );
    if (best.promotion) {
      withOffer.add(id);
      promotion += best.discountAmount;
    }
    return { id, name: lines[0].products.vendors?.store_name ?? "Store", subtotal: vendorSubtotal, fee };
  });

  const founderAvailable = karachi && !!o.founder?.on;
  const founder = founderAvailable && !!o.founder?.picked;
  const delivery = founder ? Number(o.founder!.fee) : standardDelivery;

  // a running offer beats a typed coupon for the same store
  const c = o.coupon && !withOffer.has(o.coupon.vendor_id) ? o.coupon : null;
  const couponBase = c ? sum(byVendor.get(c.vendor_id) ?? []) : 0;
  const coupon = c ? Math.min(couponBase, c.discount_type === "percentage" ? round2(couponBase * (Number(c.amount) / 100)) : Number(c.amount)) : 0;

  const gameMinMet = !!o.game && subtotal >= o.game.min_order;
  const game = gameMinMet ? round2(Math.max(0, subtotal - coupon - promotion) * (o.game!.percent / 100)) : 0;
  const beforeWallet = Math.max(0, subtotal + delivery - coupon - promotion - game);
  const wallet = Math.min(o.wallet ?? 0, beforeWallet);
  return {
    subtotal,
    stores,
    karachi,
    karachiFree,
    standardDelivery,
    founderAvailable,
    founder,
    delivery,
    promotion,
    coupon,
    couponBlocked: !!o.coupon && withOffer.has(o.coupon.vendor_id),
    couponUnused: !!o.coupon && !byVendor.has(o.coupon.vendor_id),
    game,
    gameMinMet,
    wallet,
    /** The amount that earns reward points. */
    earnsOn: Math.max(0, Math.max(0, subtotal - coupon - promotion - game) - wallet),
    total: round2(beforeWallet - wallet),
  };
}
