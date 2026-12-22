import { useState, type FormEvent, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@kmo/shared/auth";
import { applyAsDropshipper, getMyDropshipper } from "@kmo/shared/api";
import { Button, Input } from "@kmo/shared/ui";
import { supabase } from "../lib/supabase";

/** Lets only approved dropshippers into the portal. Signed-in users who never
 *  applied get the application form; pending/rejected/suspended see why. */
export function RequireDropshipper({ children }: { children: ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const signedIn = !!user && !user.is_anonymous;
  const { data: me, isLoading } = useQuery({
    queryKey: ["my-dropshipper", user?.id],
    queryFn: () => getMyDropshipper(supabase, user!.id),
    enabled: signedIn,
  });

  if (loading || (signedIn && isLoading)) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Loading…</div>;
  }
  if (!signedIn) return <Navigate to="/login" replace />;

  if (!me) return <ApplyForm userId={user.id} onSignOut={signOut} />;

  if (me.status === "pending") {
    return (
      <Blocked
        eyebrow="Pending approval"
        title="Your application is under review"
        body="The KMO team will check your details and approve your account soon. We'll contact you on WhatsApp."
        onSignOut={signOut}
      />
    );
  }
  if (me.status === "rejected") {
    return (
      <Blocked
        eyebrow="Not approved"
        title="Your application wasn't approved"
        body={me.admin_note || "Contact KMO support for details."}
        onSignOut={signOut}
      />
    );
  }
  if (me.status === "suspended") {
    return (
      <Blocked
        eyebrow="Account suspended"
        title="Your dropship account is suspended"
        body={me.admin_note || "Contact KMO support if you think this is a mistake."}
        onSignOut={signOut}
      />
    );
  }
  return <>{children}</>;
}

function Blocked({ eyebrow, title, body, onSignOut }: { eyebrow: string; title: string; body: string; onSignOut: () => Promise<void> }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-8">
      <div className="max-w-md rounded-xl border border-border bg-surface p-8 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-warning">{eyebrow}</p>
        <h1 className="mt-2 text-xl font-bold text-ink">{title}</h1>
        <p className="mt-2 text-sm text-muted">{body}</p>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="mt-4 rounded-full border border-primary px-5 py-2 text-sm font-semibold text-primary"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

/** An existing KMO account (e.g. a customer) applying to dropship. */
function ApplyForm({ userId, onSignOut }: { userId: string; onSignOut: () => Promise<void> }) {
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [city, setCity] = useState("Karachi");
  const [businessName, setBusinessName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await applyAsDropshipper(supabase, userId, {
        full_name: fullName.trim(),
        phone: phone.trim(),
        city: city.trim() || null,
        business_name: businessName.trim() || null,
        cnic: null,
        payout_method: null,
        payout_account_title: null,
        payout_account_number: null,
        bank_name: null,
      });
      await queryClient.invalidateQueries({ queryKey: ["my-dropshipper"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send your application.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <form onSubmit={submit} className="flex w-full max-w-md flex-col gap-4 rounded-xl border border-border bg-surface p-8">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-accent">KMO Dropship</p>
        <h1 className="text-xl font-bold text-ink">Apply to become a dropshipper</h1>
        <p className="text-sm text-muted">You're signed in with your KMO account. Send these details and our team will review them.</p>
        <Input label="Full name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <Input label="Phone (WhatsApp)" required value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Input label="City" required value={city} onChange={(e) => setCity(e.target.value)} />
        <Input label="Page / shop name (optional)" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Sending…" : "Send application"}
        </Button>
        <button type="button" onClick={() => void onSignOut()} className="text-sm font-semibold text-muted">
          Sign out
        </button>
      </form>
    </div>
  );
}
