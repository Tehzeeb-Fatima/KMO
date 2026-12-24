// Supabase Edge Function: game  (KMO Bazaar Dash, /game)
//
// The browser is never trusted with the score. "start" gives the player a
// random seed; the falling items (which item, its points, when it falls) all
// come from that seed, with the same generator the game page uses. "finish"
// receives only WHICH items were caught, regenerates the items here and adds
// up the points itself. So the most anyone can get, even with a script, is
// the perfect score of their own random game, never a made-up number.
//
// Rules: play any number of times, ONE code per email (raised by better scores), IP_DAILY_LIMIT games per
// IP per day, a game must last the full 20 seconds, finish only once.
//
// verify_jwt = false: players don't have an account yet.
// Deploy: npx supabase functions deploy game --no-verify-jwt

import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GAME_SECONDS = 20;
const IP_DAILY_LIMIT = 60;
const MAX_POSSIBLE = 500; // higher than any real game can reach; above it is a forgery
const MIN_ORDER = 2500;
const VOUCHER_DAYS = 30;

// Score slabs → % off. Keep in step with SLABS in apps/customer/public/game.html.
const SLABS: [number, number, number][] = [
  [180, 240, 5],
  [241, 260, 10],
  [261, 290, 15],
  [291, 500, 17],
];

// ---- The item generator. MUST stay identical to gen() in game.html. ----
function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Drop = { t: number; p: number; bad: boolean };
function gen(seed: number): Drop[] {
  const rng = mulberry32(seed);
  const out: Drop[] = [];
  let t = 0;
  while (t < GAME_SECONDS) {
    const bad = rng() < 0.35;
    let p: number;
    if (bad) {
      rng(); // which bad emoji
      p = -(20 + Math.floor(rng() * 11)); // −20 … −30
    } else {
      rng(); // gold or not
      rng(); // which good emoji
      p = 1 + Math.floor(rng() * 10); // +1 … +10
    }
    rng(); // x position
    rng(); // fall speed
    out.push({ t, p, bad });
    t += Math.max(0.17, 0.34 - t * 0.009);
  }
  return out;
}

function percentFor(score: number): number {
  for (const [lo, hi, pct] of SLABS) if (score >= lo && score <= hi) return pct;
  return 0;
}

function randomCode(len: number, alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

const EMAIL_RE = /^[^\s@,<>]+@[^\s@,<>]+\.[a-z]{2,}$/i;
const UUID_RE = /^[0-9a-f-]{36}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  if (body.action === "start") {
    const name = String(body.name ?? "").trim().replace(/\s+/g, " ");
    const email = String(body.email ?? "").trim().toLowerCase();
    // Name is optional (the start screen only asks for the email).
    if (name.length > 60 || /[<>]/.test(name)) return json({ error: "Bad request" }, 400);
    if (email.length > 160 || !EMAIL_RE.test(email)) {
      return json({ error: "Please enter a correct email, e.g. name@gmail.com" }, 400);
    }

    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
    const ipHash = ip ? await sha256(ip + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!.slice(-16)) : null;
    if (ipHash) {
      const since = new Date(Date.now() - 24 * 3600_000).toISOString();
      const { count } = await admin
        .from("game_plays")
        .select("id", { count: "exact", head: true })
        .eq("ip_hash", ipHash)
        .gte("created_at", since);
      if ((count ?? 0) >= IP_DAILY_LIMIT) {
        return json({ error: "Too many games from this connection today. Try again tomorrow." }, 429);
      }
    }

    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const { data: play, error } = await admin
      .from("game_plays")
      .insert({ name, email, ip_hash: ipHash, seed })
      .select("id, seed")
      .single();
    if (error || !play) {
      return json({ error: "Could not start the game. Please try again." }, 500);
    }
    return json({ playId: play.id, seed: Number(play.seed) });
  }

  if (body.action === "finish") {
    const playId = String(body.playId ?? "");
    if (!UUID_RE.test(playId)) return json({ error: "Bad request" }, 400);
    const caughtRaw = body.caught;
    if (!Array.isArray(caughtRaw) || caughtRaw.length > 400) return json({ error: "Bad request" }, 400);

    const { data: play } = await admin
      .from("game_plays")
      .select("id, email, seed, started_at, finished_at")
      .eq("id", playId)
      .maybeSingle();
    if (!play) return json({ error: "Game not found." }, 404);
    if (play.finished_at) return json({ error: "This game is already finished." }, 409);

    // The game runs 20 s after "start"; allow a little clock/network slack.
    const elapsed = (Date.now() - new Date(play.started_at).getTime()) / 1000;
    if (elapsed < GAME_SECONDS - 1) return json({ error: "Game finished too fast." }, 400);
    if (elapsed > 15 * 60) return json({ error: "This game has expired." }, 400);

    const drops = gen(Number(play.seed));
    const caught = [...new Set(caughtRaw.map((n) => Number(n)))].filter(
      (n) => Number.isInteger(n) && n >= 0 && n < drops.length,
    );
    if (caught.length !== caughtRaw.length) return json({ error: "Bad request" }, 400);

    const sum = caught.reduce((s, i) => s + drops[i].p, 0);
    const score = Math.max(0, sum);
    if (score > MAX_POSSIBLE) return json({ error: "Bad request" }, 400);

    const shareId = randomCode(10, "abcdefghijkmnpqrstuvwxyz23456789");
    // finished_at is null in the filter: two "finish" calls at once can't both win.
    const { data: done } = await admin
      .from("game_plays")
      .update({ finished_at: new Date().toISOString(), score, caught, share_id: shareId })
      .eq("id", play.id)
      .is("finished_at", null)
      .select("id")
      .maybeSingle();
    if (!done) return json({ error: "This game is already finished." }, 409);

    // Play as often as you like, but one code per email: a better score raises
    // the % of the same code; once the code is used, that email gets no more.
    const won = percentFor(score);
    let percent = 0;
    let code: string | null = null;
    let expiresAt: string | null = null;
    let message: string | null = null;
    const { data: mine } = await admin
      .from("game_vouchers")
      .select("code, percent, expires_at, used_at")
      .ilike("email", play.email)
      .maybeSingle();
    if (mine?.used_at) {
      message = "You've already used your discount code. Play just for fun!";
    } else if (mine) {
      code = mine.code;
      percent = Number(mine.percent);
      expiresAt = mine.expires_at;
      if (won > percent) {
        const exp = new Date(Date.now() + VOUCHER_DAYS * 86400_000).toISOString();
        const { data: up } = await admin
          .from("game_vouchers")
          .update({ percent: won, play_id: play.id, expires_at: exp })
          .eq("code", mine.code)
          .is("used_at", null)
          .select("code")
          .maybeSingle();
        if (up) {
          percent = won;
          expiresAt = exp;
          message = `New best! Your code is now ${won}% off.`;
        }
      } else if (won > 0) {
        message = `Your code stays at ${percent}% off. Beat it for more!`;
      }
    } else if (won > 0) {
      percent = won;
      for (let tries = 0; tries < 5 && !code; tries++) {
        const candidate = `GAME-${randomCode(6)}`;
        const exp = new Date(Date.now() + VOUCHER_DAYS * 86400_000).toISOString();
        const { error } = await admin.from("game_vouchers").insert({
          code: candidate,
          play_id: play.id,
          email: play.email,
          percent,
          min_order: MIN_ORDER,
          expires_at: exp,
        });
        if (!error) {
          code = candidate;
          expiresAt = exp;
        }
      }
    }

    return json({ score, percent, code, minOrder: MIN_ORDER, expiresAt, shareId, message });
  }

  return json({ error: "Bad request" }, 400);
});

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}
