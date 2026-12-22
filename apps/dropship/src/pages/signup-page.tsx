import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { AuthLayout, Button, Input, PasswordInput, Turnstile } from "@kmo/shared/ui";
import { useAuth } from "@kmo/shared/auth";
import { signUpWithCaptcha } from "@kmo/shared/api";
import { supabase } from "../lib/supabase";
import kmoIcon from "../assets/kmo-icon.png";

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";

export function SignupPage() {
  const { user } = useAuth();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("Karachi");
  const [businessName, setBusinessName] = useState("");
  const [refCode, setRefCode] = useState(() => new URLSearchParams(window.location.search).get("ref") ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);

  // Signed in already (e.g. a KMO customer): the portal itself asks them to apply.
  if (user && !user.is_anonymous) return <Navigate to="/" replace />;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (TURNSTILE_SITE_KEY && !captchaToken) {
      setError("Please complete the security check.");
      return;
    }
    setSubmitting(true);
    try {
      await signUpWithCaptcha(supabase, {
        email: email.trim(),
        password,
        captchaToken,
        redirectTo: `${window.location.origin}/login`,
        data: {
          full_name: fullName.trim(),
          phone: phone.trim(),
          city: city.trim(),
          business_name: businessName.trim(),
          ...(refCode.trim() ? { ref: refCode.trim().toUpperCase() } : {}),
          signup_as: "dropshipper",
        },
      });
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign up failed. Please try again.");
    } finally {
      setSubmitting(false);
      setCaptchaResetKey((k) => k + 1);
    }
  }

  if (submitted) {
    return (
      <AuthLayout
        logoSrc={kmoIcon}
        eyebrow="KMO Dropship"
        title="Application received"
        subtitle={`We've sent a confirmation link to ${email}. After you confirm, our team reviews your application and you'll be able to sign in once it's approved.`}
      >
        <Link to="/login" className="text-sm font-semibold text-primary hover:text-primary-light">
          Back to sign in
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      logoSrc={kmoIcon}
      eyebrow="KMO Dropship"
      title="Become a KMO dropshipper"
      subtitle="Sell our products on WhatsApp, Facebook or Instagram at your own price. We deliver, you keep the profit."
      panelHeadline="Your shop, our stock."
      panelBody="Pick products, set your own price, earn the difference. No stock, no investment."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-primary hover:text-primary-light">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input label="Full name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <Input label="Phone (WhatsApp)" required placeholder="03xx xxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Input label="City" required value={city} onChange={(e) => setCity(e.target.value)} />
        <Input
          label="Page / shop name (optional)"
          placeholder="e.g. your Facebook or Instagram page"
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
        />
        <Input label="Invite code (optional)" value={refCode} onChange={(e) => setRefCode(e.target.value)} />
        <Input label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordInput label="Password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        {TURNSTILE_SITE_KEY ? (
          <Turnstile siteKey={TURNSTILE_SITE_KEY} onToken={setCaptchaToken} resetKey={captchaResetKey} />
        ) : null}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" disabled={submitting} className="mt-1 w-full">
          {submitting ? "Creating account…" : "Create account"}
        </Button>
      </form>
    </AuthLayout>
  );
}
