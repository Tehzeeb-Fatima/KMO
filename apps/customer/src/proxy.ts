import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Paths that must always work, even while the site is in maintenance mode —
// the admin needs /login to sign in and unlock the rest of the site, and
// /maintenance itself must never redirect to itself.
// /reset-password is where invited vendors set their first password, so it
// can't be blocked either. The service worker and app manifest must load too,
// or installed apps break while the site is in maintenance.
const ALWAYS_ALLOWED = ["/maintenance", "/login", "/offline", "/reset-password", "/sw.js", "/manifest.webmanifest", "/game"];

const PREVIEW_COOKIE = "kmo_preview";

// "Site is open" is remembered for 5 minutes, so it isn't asked on every request.
let openUntil = 0;

export async function proxy(request: NextRequest) {
  // One address for Google: www.karachimartonline.com served the same pages
  // and was reported as duplicate content.
  if (request.nextUrl.hostname === "www.karachimartonline.com") {
    const url = request.nextUrl.clone();
    url.hostname = "karachimartonline.com";
    url.port = "";
    return NextResponse.redirect(url, 308);
  }

  const { pathname } = request.nextUrl;
  if (ALWAYS_ALLOWED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !anonKey) return NextResponse.next();

  if (Date.now() < openUntil) return NextResponse.next();

  let response = NextResponse.next({ request });
  const cookieDomain = request.nextUrl.hostname.endsWith("karachimartonline.com")
    ? ".karachimartonline.com"
    : undefined;

  try {
    const supabase = createServerClient(supabaseUrl, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[],
        ) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, { ...options, domain: cookieDomain });
          }
        },
      },
    });

    const { data: settings, error } = await supabase
      .from("platform_settings")
      .select("maintenance_mode")
      .eq("id", true)
      .maybeSingle();

    if (!settings?.maintenance_mode) {
      if (!error) openUntil = Date.now() + 5 * 60_000;
      return response;
    }

    // Secret preview link (?preview=<token>): remembers the visitor in a cookie
    // so vendors/testers can browse the real site while it's in maintenance.
    const previewParam = request.nextUrl.searchParams.get("preview");
    if (previewParam) {
      const { data: valid } = await supabase.rpc("is_valid_preview_token", { candidate: previewParam });
      if (valid === true) {
        const clean = request.nextUrl.clone();
        clean.searchParams.delete("preview");
        const redirect = NextResponse.redirect(clean);
        for (const c of response.cookies.getAll()) redirect.cookies.set(c);
        redirect.cookies.set(PREVIEW_COOKIE, previewParam, {
          httpOnly: true,
          secure: true,
          sameSite: "lax",
          path: "/",
          maxAge: 60 * 60 * 24 * 30,
        });
        return redirect;
      }
    }
    const previewCookie = request.cookies.get(PREVIEW_COOKIE)?.value;
    if (previewCookie) {
      const { data: valid } = await supabase.rpc("is_valid_preview_token", { candidate: previewCookie });
      if (valid === true) return response;
    }

    // Maintenance is on — let the super admin through, everyone else gets
    // redirected to the maintenance page.
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      if (profile?.role === "admin") {
        return response;
      }
    }

    const url = request.nextUrl.clone();
    url.pathname = "/maintenance";
    return NextResponse.redirect(url);
  } catch {
    // If Supabase is unreachable, fail open rather than taking the whole site down.
    return response;
  }
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|apk)$).*)"],
};
