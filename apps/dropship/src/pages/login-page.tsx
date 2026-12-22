import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { AuthLayout, Button, Input, PasswordInput } from "@kmo/shared/ui";
import { useAuth } from "@kmo/shared/auth";
import { supabase } from "../lib/supabase";
import kmoIcon from "../assets/kmo-icon.png";

export function LoginPage() {
  const { user, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  if (!loading && user && !user.is_anonymous) return <Navigate to="/" replace />;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setSubmitting(false);
    if (error) {
      setError(
        /confirm/i.test(error.message)
          ? "Please confirm your email first: open the link we sent you."
          : "Wrong email or password.",
      );
    }
  }

  async function forgotPassword() {
    setError(null);
    if (!email.trim()) {
      setError("Enter your email above first.");
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${import.meta.env.VITE_CUSTOMER_URL ?? "https://karachimartonline.com"}/reset-password`,
    });
    if (error) setError(error.message);
    else setResetSent(true);
  }

  return (
    <AuthLayout
      logoSrc={kmoIcon}
      eyebrow="KMO Dropship"
      title="Sign in"
      subtitle="Sell KMO products to your own customers. We pack, ship and handle the vendor."
      panelHeadline="Your shop, our stock."
      panelBody="Pick products, set your own price, earn the difference. No stock, no investment."
      footer={
        <>
          New to KMO Dropship?{" "}
          <Link to="/signup" className="font-semibold text-primary hover:text-primary-light">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordInput label="Password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        {resetSent ? <p className="text-sm text-success">Password reset link sent to your email.</p> : null}
        <Button type="submit" disabled={submitting} className="mt-1 w-full">
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
        <button type="button" onClick={() => void forgotPassword()} className="text-sm font-semibold text-primary">
          Forgot password?
        </button>
      </form>
    </AuthLayout>
  );
}
