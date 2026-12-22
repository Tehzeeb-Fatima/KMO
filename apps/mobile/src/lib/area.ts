import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { getMyDropshipper } from "@kmo/shared/api";
import { supabase } from "./supabase";

/** One app, three sides: shopping, a store's side, and a dropshipper's side.
 *  Which one opens is decided at login and remembered on the phone. The
 *  database decides what each person may see; this only picks the screens. */
export type Area = "shop" | "seller" | "ds";
interface State { area: Area; /** has a dropship account (so the shop side can offer a way back) */ ds: boolean }

const KEY = "kmo_area";
let state: State | null = null;
const subs = new Set<() => void>();
const put = (s: State) => {
  state = s;
  subs.forEach((f) => f());
};
AsyncStorage.getItem(KEY).then(
  (v) => state ?? put(v ? (JSON.parse(v) as State) : { area: "shop", ds: false }),
  () => state ?? put({ area: "shop", ds: false }),
);

/** null for the moment before the phone's memory has been read. */
export const useArea = () =>
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);

export function setArea(area: Area, ds = state?.ds ?? false) {
  put({ area, ds });
  AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
}

export const HOME = { shop: "/", seller: "/seller", ds: "/ds" } as const;

/** After login: where this person belongs. */
export async function findArea(userId: string, role: string | undefined): Promise<Area> {
  if (role === "vendor") {
    setArea("seller", false);
    return "seller";
  }
  const d = await getMyDropshipper(supabase, userId).catch(() => null);
  const area = d ? "ds" : "shop";
  setArea(area, !!d);
  return area;
}
