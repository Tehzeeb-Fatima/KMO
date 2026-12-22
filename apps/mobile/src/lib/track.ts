import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

type Step = "visit" | "product_view" | "add_to_cart" | "checkout_view" | "order_placed";
const KEY = "kmo_visitor_id";
let id: string | null = null;

/** One step of the visitor's journey, for the admin "Customer journey" page.
 *  Never throws and never slows a screen. Development runs are not counted. */
export async function track(step: Step, productId?: string | null): Promise<void> {
  if (__DEV__) return;
  try {
    id ??= await AsyncStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      await AsyncStorage.setItem(KEY, id);
    }
    await supabase.rpc("track_visitor_event" as never, { p_visitor: id, p_event: step, p_product: productId ?? null } as never);
  } catch {
    /* tracking must never get in the way */
  }
}
