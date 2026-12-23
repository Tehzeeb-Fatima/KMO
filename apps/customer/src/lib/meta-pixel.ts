import { track, type JourneyEvent } from "./track";
/** Meta (Facebook) Pixel helpers. Every call is a no-op until the pixel has
 *  loaded, and the pixel only loads when NEXT_PUBLIC_META_PIXEL_ID is set, so
 *  nothing here can break a page. */

export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "";

type Fbq = (command: string, event: string, params?: Record<string, unknown>, options?: { eventID?: string }) => void;

declare global {
  interface Window {
    fbq?: Fbq;
  }
}

const JOURNEY: Record<string, JourneyEvent> = {
  ViewContent: "product_view",
  AddToCart: "add_to_cart",
  InitiateCheckout: "checkout_view",
  Purchase: "order_placed",
};

/** Also records the step for the admin "Customer journey" page. */
function trackJourney(name: string, params?: Record<string, unknown>): void {
  const step = JOURNEY[name];
  if (!step) return;
  const ids = (Array.isArray(params?.content_ids) ? params.content_ids : []).filter((x): x is string => typeof x === "string");
  // Checkout and order: one step per product, so the journey shows what was bought.
  if (step === "order_placed" || step === "checkout_view") {
    const unique = [...new Set(ids)];
    if (unique.length === 0) track(step, null);
    for (const id of unique) track(step, id);
    return;
  }
  track(step, ids[0] ?? null);
}

export function trackEvent(name: string, params?: Record<string, unknown>, eventId?: string): void {
  trackJourney(name, params);
  if (typeof window === "undefined" || typeof window.fbq !== "function") return;
  try {
    window.fbq("track", name, params, eventId ? { eventID: eventId } : undefined);
  } catch {
    // tracking must never break the page
  }
}

/** Purchase fires once per order, even if the confirmation page is refreshed. */
export function trackPurchaseOnce(orderKey: string, params: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  if (typeof window.fbq !== "function") {
    trackJourney("Purchase", params);
    return;
  }
  const key = `kmo-pixel-purchase:${orderKey}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
  } catch {
    // no storage: still send it once for this page view
  }
  trackEvent("Purchase", params, orderKey);
}
