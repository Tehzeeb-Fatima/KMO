// Supabase Edge Function: admin_create_dropshipper
//
// Lets a signed-in admin add a dropshipper from the admin panel, approved
// straight away. A new email gets an account with the password the admin typed;
// an email that already shops on KMO keeps its own password.
//
// Deploy with: pnpm dlx supabase functions deploy admin_create_dropshipper

import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const caller = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: userData, error: userError } = await caller.auth.getUser();
    if (userError || !userData.user) return json({ error: "Please sign in again." }, 401);

    const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });
    const { data: callerProfile } = await admin
      .from("profiles")
      .select("role")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (callerProfile?.role !== "admin") return json({ error: "Only admins can add dropshippers." }, 403);

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const text = (key: string) => (typeof body?.[key] === "string" ? (body[key] as string).trim() : "");
    const fullName = text("fullName");
    const email = text("email").toLowerCase();
    const phone = text("phone");
    const password = typeof body?.password === "string" ? body.password : "";

    if (!fullName) return json({ error: "Enter the dropshipper's name." }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Enter a valid email address." }, 400);
    if (phone.replace(/\D/g, "").length < 10) return json({ error: "Enter a valid phone number." }, 400);

    const { data: found, error: findError } = await caller.rpc("admin_list_users").eq("email", email);
    if (findError) return json({ error: "Couldn't check this email. Please try again." }, 500);
    const existing = (found as { id: string; role: string; pending_vendor: boolean }[] | null)?.[0];

    let id: string;
    if (existing) {
      // Vendors and dropshippers must never meet, so one account can't be both.
      if (existing.role !== "customer" || existing.pending_vendor) {
        return json({ error: "This email belongs to a vendor or staff account. Use a different email." }, 409);
      }
      const { data: row } = await admin.from("dropshippers").select("status").eq("id", existing.id).maybeSingle();
      if (row) return json({ error: `This person is already in the list (${row.status}).` }, 409);
      id = existing.id;
    } else {
      if (password.length < 8) return json({ error: "Password must be at least 8 characters." }, 400);
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, phone },
      });
      if (createError || !created.user) {
        return json({ error: createError?.message ?? "Couldn't create the account." }, 400);
      }
      id = created.user.id;
    }

    // Written as the admin, not the service role: the table only accepts
    // "approved" from an admin.
    const { error: rowError } = await caller.from("dropshippers").insert({
      id,
      full_name: fullName,
      phone,
      city: text("city") || null,
      business_name: text("businessName") || null,
      status: "approved",
    });
    if (rowError) {
      if (!existing) await admin.auth.admin.deleteUser(id);
      return json({ error: "Couldn't add the dropshipper. Nothing was saved." }, 500);
    }

    await admin.from("audit_logs").insert({
      actor_id: userData.user.id,
      action: "dropshipper.created",
      target_type: "dropshipper",
      target_id: id,
      metadata: { email, existing_account: !!existing },
    });

    return json({ ok: true, id, existing: !!existing });
  } catch {
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
