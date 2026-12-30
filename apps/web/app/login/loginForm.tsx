"use client";

import { loginSchema, meSchema } from "@hostaria/shared";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/passwordInput";
import { ApiError, api } from "@/lib/api";
import { useTranslation } from "@/lib/useTranslation";

/** El formulario de entrada. La página (servidor) le pone el título de la pestaña. */
export const LoginForm = () => {
  const router = useRouter();
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // El mismo esquema que valida la API: si pasa aquí, la API no lo rechazará por formato.
    const parsed = loginSchema.safeParse({
      email: form.get("email"),
      password: form.get("password"),
    });
    if (!parsed.success) {
      setError(t("login.invalid"));
      return;
    }
    setPending(true);
    setError(null);
    try {
      await api("/auth/login", { method: "POST", body: parsed.data });
      // Un hotel a medio configurar entra por la Bienvenida (solo dirección puede terminarla).
      // Un admin de la plataforma sin hotel, directo a su consola.
      const me = await api("/auth/me", { schema: meSchema });
      router.replace(
        !me.hotel
          ? "/plataforma"
          : !me.hotel.onboarded && me.role === "owner"
            ? "/bienvenida"
            : "/resumen",
      );
      // La API dejó la cookie con tu idioma: que el servidor vuelva a pintar con él.
      router.refresh();
    } catch (caught) {
      const suspended =
        caught instanceof ApiError &&
        (caught.body as { code?: string } | null)?.code === "hotelSuspended";
      setError(
        suspended
          ? t("login.suspended")
          : caught instanceof ApiError && caught.status === 401
            ? t("login.wrong")
            : t("login.failed"),
      );
      setPending(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="flex w-full max-w-sm flex-col gap-6 rounded-panel border border-line bg-surface p-8">
        <div className="flex flex-col gap-1">
          <span className="flex items-center gap-2.5 font-display text-2xl font-bold tracking-tight">
            <Logo size={36} />
            <span>
              hostar<span className="text-action">.ia</span>
            </span>
          </span>
          <h1 className="text-base font-semibold">{t("login.heading")}</h1>
        </div>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <Label>
            {t("login.email")}
            <Input name="email" type="email" autoComplete="email" required />
          </Label>
          <Label>
            {t("login.password")}
            <PasswordInput name="password" autoComplete="current-password" required />
          </Label>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? t("login.submitting") : t("login.submit")}
          </Button>
        </form>
      </div>
    </main>
  );
};
