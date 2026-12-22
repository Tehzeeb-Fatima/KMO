import { createClient } from "@supabase/supabase-js";
import { revalidateTag } from "next/cache";
import { SHOP_CACHE_TAGS } from "@/lib/server-cache";

// No cookies are used: the caller proves who they are with their own login token.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST",
  "Access-Control-Allow-Headers": "authorization",
  "Access-Control-Max-Age": "86400",
};

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** The admin panel calls this after saving categories, settings or promotions,
 *  so shoppers see the change now instead of when the cache runs out. */
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /i, "");
  if (!token) return Response.json({ error: "Not allowed." }, { status: 401, headers: CORS });

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } },
  );
  const { data } = await supabase.auth.getUser(token);
  const { data: profile } = data.user
    ? await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle()
    : { data: null };
  if (profile?.role !== "admin" && profile?.role !== "staff") {
    return Response.json({ error: "Not allowed." }, { status: 403, headers: CORS });
  }

  for (const tag of Object.values(SHOP_CACHE_TAGS)) revalidateTag(tag, { expire: 0 });
  return Response.json({ ok: true }, { headers: CORS });
}
