import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, ReturnStatus } from "../types";

type Client = SupabaseClient<Database>;
type ReturnRow = Database["public"]["Tables"]["returns"]["Row"];

export interface ReturnWithOrder extends ReturnRow {
  orders: { order_number: string; vendor_id: string } | null;
}

const PHOTO_BUCKET = "return-photos";

/** Temporary links (1 hour) for the private return photos, in the same order. */
export async function getReturnPhotoUrls(supabase: Client, paths: string[]): Promise<string[]> {
  if (!paths.length) return [];
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
  if (error) throw error;
  return data.map((d) => d.signedUrl).filter((url): url is string => !!url);
}

export async function createReturnRequest(
  supabase: Client,
  input: { orderId: string; orderItemId?: string; customerId: string; reason: string; photos: Blob[] },
): Promise<ReturnRow> {
  if (!input.photos.length) throw new Error("Please take at least one photo of the item.");
  const paths: string[] = [];
  for (const photo of input.photos) {
    const path = `${input.customerId}/${input.orderId}/${crypto.randomUUID()}.jpg`;
    const { error: uploadError } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(path, photo, { contentType: "image/jpeg" });
    if (uploadError) throw new Error("Couldn't upload the photo. Check your internet and try again.");
    paths.push(path);
  }
  const { data, error } = await supabase
    .from("returns")
    .insert({
      order_id: input.orderId,
      order_item_id: input.orderItemId,
      customer_id: input.customerId,
      reason: input.reason,
      photos: paths,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function listMyReturns(supabase: Client): Promise<ReturnWithOrder[]> {
  const { data, error } = await supabase
    .from("returns")
    .select("*, orders(order_number, vendor_id)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as unknown as ReturnWithOrder[];
}

export async function listAllReturns(supabase: Client): Promise<ReturnWithOrder[]> {
  const { data, error } = await supabase
    .from("returns")
    .select("*, orders(order_number, vendor_id)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as unknown as ReturnWithOrder[];
}

export async function updateReturnStatus(
  supabase: Client,
  id: string,
  status: ReturnStatus,
  adminNotes?: string,
): Promise<ReturnRow> {
  const { data, error } = await supabase
    .from("returns")
    .update({ status, admin_notes: adminNotes })
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}
