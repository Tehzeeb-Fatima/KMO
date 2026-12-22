"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AuthLayout, Button, Input, PasswordInput } from "@kmo/shared/ui";
import { useAuth } from "@kmo/shared/auth";
import { mergeCartLines, readCartLines } from "@kmo/shared/api";
import { supabase } from "@/lib/supabase";
import { dropshipPanelFor } from "@/lib/dropship-panel";
import { friendlyError } from "@/lib/friendly-error";
import { useLanguage } from "@/lib/i18n/language-context";

const VENDOR_URL = process.env.NEXT_PUBLIC_VENDOR_URL ?? "https://vendor.karachimartonline.com";
const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_URL ?? "https://admin.karachimartonline.com";

/** Vendor/admin live on their own subdomains — send each role to its own area
 *  after sign-in. Customers go to `next` when given (e.g. back to the store
 *  page they were trying to follow), falling back to the homepage — only
 *  ever a same-site path, never an absolute URL from the query string. */
function pathForRole(role: string | undefined, next: string | null) {
  if (role === "admin") return ADMIN_URL;
  if (role === "vendor") return VENDOR_URL;
  return next && next.startsWith("/") ? next : "/";
}

/** Dropshippers go to their panel, unless `next` says they came to shop. */
async function pathForUser(userId: string, role: string | undefined, next: string | null) {
  const path = pathForRole(role, next);
  if (path !== "/" || next) return path;
  return (await dropshipPanelFor(userId)) ?? path;
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const { user, profile, loading } = useAuth();
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  // sent here by checkout because the guest's email already has an account
  const existingAccount = searchParams.get("existing") === "1";

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // email/password
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [password, setPassword] = useState("");

  // Already signed in: go to their own area once their role is known. While
  // the form is signing them in, handleEmailSubmit does this itself.
  const signedIn = !!user && !user.is_anonymous;
  const userId = signedIn ? user.id : null;
  const role = profile?.role;
  useEffect(() => {
    if (!userId || loading || submitting) return;
    let left = false;
    void pathForUser(userId, role, next).then((target) => {
      if (left) return;
      if (target.startsWith("/")) router.replace(target);
      else window.location.href = target;
    });
    return () => {
      left = true;
    };
  }, [userId, loading, submitting, role, next, router]);
  if (signedIn) return null;

  /** Vendor/admin dashboards live on their own subdomains — a plain
   * navigation (not the Next.js router) is needed to actually load them. */
  async function redirectAfterSignIn(userId: string) {
    const { data } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
    const target = await pathForUser(userId, data?.role, next);
    if (target.startsWith("/")) {
      router.replace(target);
    } else {
      window.location.href = target;
    }
  }

  async function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    // A guest's cart belongs to the guest session, so save it before signing in
    const { data: sess } = await supabase.auth.getSession();
    const guestLines = sess.session?.user.is_anonymous ? await readCartLines(supabase) : [];
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setSubmitting(false);
      setError(friendlyError(error));
      return;
    }
    if (guestLines.length) await mergeCartLines(supabase, data.user.id, guestLines).catch(() => {});
    // drop anything cached for the guest (cart, addresses)
    await queryClient.invalidateQueries();
    await redirectAfterSignIn(data.user.id);
  }

  return (
    <AuthLayout
      logoSrc="/kmo-icon.png"
      title={t.auth.welcomeBack}
      subtitle={t.auth.signInSubtitle}
      panelHeadline={t.auth.panelHeadline}
      panelBody={t.auth.panelBody}
      footer={
        <>
          {t.auth.newToKmo}{" "}
          <Link href="/signup" className="font-semibold text-primary hover:text-primary-light">
            {t.auth.createAccount}
          </Link>
        </>
      }
    >
      <form onSubmit={handleEmailSubmit} className="flex flex-col gap-4">
        {existingAccount ? (
          <p className="rounded-lg bg-accent-tint px-3.5 py-3 text-[14px] font-semibold text-accent">
            This email already has an account. Sign in to finish your order. If you don&rsquo;t remember your
            password, use Forgot password.
          </p>
        ) : null}
        <Input
          label={t.auth.email}
          type="email"
          name="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <div>
          <PasswordInput
            label={t.auth.password}
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <div className="mt-1.5 text-right">
            <Link href="/reset-password" className="text-[13.5px] font-medium text-primary hover:text-primary-light">
              {t.auth.forgotPassword}
            </Link>
          </div>
        </div>
        {error ? <p className="text-[15.5px] text-danger">{error}</p> : null}
        <Button type="submit" disabled={submitting} className="mt-1 w-full">
          {submitting ? t.auth.signingIn : t.auth.signInButton}
        </Button>
      </form>
    </AuthLayout>
  );
}
