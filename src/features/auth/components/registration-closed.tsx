"use client";

import Link from "@/components/app-link";
import { useI18n } from "@/lib/i18n-provider";
import { AuthFrame } from "./auth-frame";

/** Hinweis statt Formular, wenn die Registrierung (FITTRACK_REGISTRATION=closed) geschlossen ist. */
export function RegistrationClosed() {
  const { t } = useI18n();
  return (
    <AuthFrame kind="register" title={t("auth.register.closedTitle")}>
      <p role="status" className="text-ink2">
        {t("auth.register.closedBody")}
      </p>
      <Link
        href="/login"
        className="mt-3 inline-block py-2 font-bold text-foreground underline underline-offset-4"
      >
        {t("auth.register.signIn")}
      </Link>
    </AuthFrame>
  );
}
