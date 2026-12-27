"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "@/components/app-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthFrame } from "./auth-frame";
import { registerSchema } from "../schemas";
import { useI18n } from "@/lib/i18n-provider";
import { Capacitor } from "@capacitor/core";
import { saveNativeAuthToken } from "@/lib/native/native-auth-token";
import { setCachedToken } from "@/lib/native/auth-token-cache";

export function RegisterForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const formData = new FormData(e.currentTarget);
    const data = {
      name:            formData.get("name")            as string,
      email:           formData.get("email")           as string,
      password:        formData.get("password")        as string,
      confirmPassword: formData.get("confirmPassword") as string,
    };

    const parsed = registerSchema.safeParse(data);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      setLoading(false);
      return;
    }

    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      setError(json?.error ?? t("auth.register.signInFailed"));
      setLoading(false);
      return;
    }

    // Native: the Bearer token is the real credential (same reasoning as
    // login-form.tsx). Cookie signIn runs alongside best-effort but must not
    // gate, since WKWebView's cookie store is unreliable on native and its
    // MissingCSRF failure would otherwise block an otherwise-successful
    // registration.
    if (Capacitor.isNativePlatform()) {
      // Only fire when online — see login-form.tsx's comment: next-auth's
      // signIn() does a hard `window.location.href` navigation to a
      // nonexistent /api/auth/error URL when its own getProviders() fetch
      // fails (as it always does offline), which .catch() can't intercept
      // since it's not a rejection. That blew away the SPA entirely.
      if (typeof navigator === "undefined" || navigator.onLine) {
        void signIn("credentials", {
          email:    data.email,
          password: data.password,
          redirect: false,
        }).catch(() => {});
      }

      try {
        const res2 = await fetch("/api/auth/native-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        const json = res2.ok ? await res2.json() : null;
        const token = json?.data?.token as string | undefined;
        if (!token) {
          setError(t("auth.register.signInFailed"));
          setLoading(false);
          return;
        }
        await saveNativeAuthToken(token);
        setCachedToken(token);
      } catch {
        setError(t("auth.register.signInFailed"));
        setLoading(false);
        return;
      }

      router.push("/workouts");
      router.refresh();
      return;
    }

    const signInResult = await signIn("credentials", {
      email:    data.email,
      password: data.password,
      redirect: false,
    });
    if (signInResult?.error) {
      setError(t("auth.register.signInFailed"));
      setLoading(false);
      return;
    }

    router.push("/workouts");
    router.refresh();
  }

  return (
    <AuthFrame kind="register" title={t("auth.register.title")}>
      <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-5">
        {error && (
          <p
            id="register-error"
            role="alert"
            className="rounded-[18px] bg-destructive/12 px-4 py-3 font-medium text-destructive"
          >
            {error}
          </p>
        )}
        <div className="space-y-1.5 sm:space-y-2">
            <Label htmlFor="name">{t("auth.register.name")}</Label>
            <Input
              id="name"
              name="name"
              type="text"
              required
              autoComplete="name"
            />
          </div>
        <div className="space-y-1.5 sm:space-y-2">
            <Label htmlFor="email">{t("auth.register.email")}</Label>
            <Input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
            />
          </div>
        <div className="space-y-1.5 sm:space-y-2">
            <Label htmlFor="password">{t("auth.register.password")}</Label>
            <Input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="new-password"
              aria-describedby="password-hint"
            />
            <p id="password-hint" className="text-sm text-ink2">{t("auth.register.passwordPlaceholder")}</p>
          </div>
        <div className="space-y-1.5 sm:space-y-2">
            <Label htmlFor="confirmPassword">{t("auth.register.confirmPassword")}</Label>
            <Input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              required
              autoComplete="new-password"
            />
          </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? t("auth.register.submitting") : t("auth.register.submit")}
        </Button>
        <p className="text-center text-ink2">
          {t("auth.register.hasAccount")}{" "}
          <Link href="/login" className="inline-block py-2 font-bold text-foreground underline underline-offset-4">
            {t("auth.register.signIn")}
          </Link>
        </p>
      </form>
    </AuthFrame>
  );
}
