import { PASSWORD_MIN_LENGTH, signupSchema } from "@hostaria/shared";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { z } from "zod";
import { ROLE_KEYS } from "@/features/session/roles";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/feedback";
import { type FieldErrors, parseForm } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import { useInvitationQuery, useJoinMutation, useSignupMutation } from "./useSignupQuery";

type Field = "name" | "password" | "hotelName" | "legalName" | "taxId" | "address";

const hotelFields = signupSchema.shape.hotel.shape;

/**
 * Capa 2 · el alta por invitación.
 *
 * El token llega detrás de «#» (`/alta#token`): esa parte de la URL el navegador no la manda
 * a ningún servidor, ni sale en el «Referer». Se lee una vez y se borra de la barra de
 * direcciones, para que no quede en el historial ni a la vista.
 *
 * El mismo enlace sirve para dos cosas: dar de alta un hotel nuevo, o unirse al
 * equipo de uno que ya existe. En el segundo caso no se piden los datos del hotel.
 */
export const useSignup = () => {
  const router = useRouter();
  const { t, intl } = useTranslation();
  const [token, setToken] = useState("");
  const [read, setRead] = useState(false);
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const invitation = useInvitationQuery(token);
  const signup = useSignupMutation();
  const join = useJoinMutation(invitation.data?.hotelName ?? "");

  useEffect(() => {
    // Solo si hay algo: en desarrollo React ejecuta el efecto dos veces, y la segunda ya
    // encontraría la URL limpia. Pisar el token con "" daría el enlace por malo.
    const fromUrl = window.location.hash.slice(1);
    if (fromUrl) {
      setToken(fromUrl);
      window.history.replaceState(null, "", window.location.pathname);
    }
    setRead(true);
  }, []);

  const existing = invitation.data?.existingAccount ?? false;
  const team = invitation.data?.kind === "team";
  // Cuenta nueva: nombre y contraseña larga. Cuenta que ya existe: solo su contraseña.
  const formSchema = z.object({
    name: existing ? z.string().optional() : z.string().trim().min(2).max(120),
    password: existing ? z.string().min(1).max(200) : z.string().min(PASSWORD_MIN_LENGTH).max(200),
    // Al unirse a un equipo, el hotel ya existe: sus campos ni se pintan ni se piden.
    hotelName: team ? z.string().optional() : hotelFields.name,
    legalName: team ? z.string().optional() : hotelFields.legalName,
    taxId: team ? z.string().optional() : hotelFields.taxId,
    address: team ? z.string().optional() : hotelFields.address,
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = parseForm(
      formSchema,
      Object.fromEntries(form.entries()),
      {
        password: existing
          ? t("signup.existingPassword")
          : t("errors.passwordTooShort", { min: PASSWORD_MIN_LENGTH }),
      },
      t,
    );
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setFailure(t("signup.invalid"));
      return;
    }
    setErrors({});
    setFailure(null);
    const { name, password, hotelName, legalName, taxId, address } = parsed.data;
    const done = {
      onSuccess: () => {
        router.replace(team ? "/resumen" : "/bienvenida");
        router.refresh();
      },
      onError: (error: Error) => setFailure(errorMessage(error, t)),
    };
    if (team) {
      join.mutate({ token, name: existing ? undefined : name, password }, done);
      return;
    }
    signup.mutate(
      {
        token,
        name: existing ? undefined : name,
        password,
        hotel: {
          name: hotelName ?? "",
          legalName: legalName ?? "",
          taxId: taxId ?? "",
          address: address ?? "",
        },
      },
      done,
    );
  };

  const problem = invitation.error instanceof ApiError ? errorMessage(invitation.error, t) : null;
  const expires = invitation.data
    ? new Intl.DateTimeFormat(intl, { day: "numeric", month: "long" }).format(
        new Date(invitation.data.expiresAt),
      )
    : "";

  return {
    // Sin token en la URL, o el enlace no vale: se explica y se ofrece el login.
    status: !read
      ? ("checking" as const)
      : !token || invitation.isError
        ? ("invalid" as const)
        : invitation.isPending
          ? ("checking" as const)
          : ("ready" as const),
    problem,
    email: invitation.data?.email ?? "",
    team,
    jobTitle: invitation.data?.jobTitle ? t(`jobTitle.${invitation.data.jobTitle}`) : "",
    // En mitad de la frase: «te invitan como limpieza».
    roleLabel: invitation.data ? t(ROLE_KEYS[invitation.data.role]).toLocaleLowerCase(intl) : "",
    hotelName: invitation.data?.hotelName ?? "",
    existing,
    expires,
    passwordMin: PASSWORD_MIN_LENGTH,
    errors,
    failure,
    submitting: signup.isPending || signup.isSuccess || join.isPending || join.isSuccess,
    submit,
  };
};

export type SignupState = ReturnType<typeof useSignup>;
