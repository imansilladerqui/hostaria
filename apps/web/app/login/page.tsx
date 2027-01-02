"use client";

import { AuthCard } from "@hostaria/design-system";
import { useT } from "@/lib/i18n";
import { LoginForm } from "@/modules/platform/loginForm";

/** Routes of this site only: `?next=` cannot lead anywhere else. */
const safeNext = () => {
  const next = new URLSearchParams(window.location.search).get("next") ?? "/";
  const url = new URL(next, window.location.origin);
  return url.origin === window.location.origin ? `${url.pathname}${url.search}` : "/";
};

const LoginPage = () => {
  const t = useT();
  return (
    <AuthCard heading={t("auth.signIn")}>
      <LoginForm onDone={() => window.location.assign(safeNext())} />
    </AuthCard>
  );
};

export default LoginPage;
