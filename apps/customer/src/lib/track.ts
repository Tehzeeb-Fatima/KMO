import { supabase } from "./supabase";

export type JourneyEvent = "visit" | "product_view" | "add_to_cart" | "checkout_view" | "order_placed";

const KEY = "kmo_visitor_id";

/** A random id kept in this browser, so one visitor's steps join up. */
function visitorId(): string | null {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

/** Records one step of the visitor's journey for the admin "Customer journey"
 *  page. Fire-and-forget: never throws, never slows the page. */
export function track(event: JourneyEvent, productId?: string | null): void {
  if (typeof window === "undefined") return;
  const id = visitorId();
  if (!id) return;
  void supabase
    .rpc("track_visitor_event" as never, { p_visitor: id, p_event: event, p_product: productId ?? null } as never)
    .then(
      () => {},
      () => {},
    );
}

/** "visit" once per browser tab session. */
export function trackVisitOnce(): void {
  try {
    if (sessionStorage.getItem("kmo_visit_tracked")) return;
    sessionStorage.setItem("kmo_visit_tracked", "1");
  } catch {
    return;
  }
  track("visit");
}
