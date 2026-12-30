import { accessRequestInputSchema, ROOM_BUCKETS } from "@hostaria/shared";
import { type FormEvent, useState } from "react";
import { ApiError } from "@/lib/api";
import { useTurnstile } from "@/lib/useTurnstile";
import type { LandingCopy, LandingLocale } from "./landingTypes";
import { useSendAccessRequest } from "./useAccessRequestQuery";

type FormCopy = LandingCopy["form"];

const isHumanCheckFailure = (failure: unknown) =>
  failure instanceof ApiError &&
  (failure.body as { code?: unknown } | null)?.code === "humanCheckFailed";

/**
 * Capa 2 · el formulario de la landing. La chispa saluda con lo que vas escribiendo (tu nombre,
 * tu hotel) y escucha mientras escribes. Valida en el navegador con el mismo esquema que la
 * API, y solo enseña un error a la vez: el primero que hay que arreglar. Manda también el token
 * de Turnstile (la prueba anti-bots).
 */
export const useAccessRequestForm = (copy: FormCopy, locale: LandingLocale) => {
  const send = useSendAccessRequest();
  const human = useTurnstile(locale);
  const [greet, setGreet] = useState(copy.greet);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");

  const onName = (value: string) => {
    const first = value.trim().split(" ")[0];
    setGreet(first ? copy.greetName.replace("{name}", first) : copy.greet);
    setError("");
  };
  const onHotel = (value: string) => {
    if (value.trim()) setGreet(copy.greetHotel.replace("{hotel}", value.trim()));
    setError("");
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const input = {
      name: value("name"),
      hotelName: value("hotelName"),
      email: value("email"),
      rooms: value("rooms"),
      town: value("town"),
      website: value("website") || undefined,
      locale,
      consent: form.get("consent") === "on",
      nickname: value("nickname") || undefined,
    };
    const parsed = accessRequestInputSchema.safeParse(input);
    if (!parsed.success) {
      const fields = new Set(parsed.error.issues.map((issue) => String(issue.path[0])));
      // El cursor va al primer campo que hay que arreglar, en el orden en que se ven.
      const first = ["name", "hotelName", "email", "town", "consent"].find((key) =>
        fields.has(key),
      );
      if (first) element.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
      setError(
        fields.has("name") || fields.has("hotelName")
          ? copy.errName
          : fields.has("email")
            ? copy.errEmail
            : fields.has("town")
              ? copy.errTown
              : fields.has("consent")
                ? copy.errOk
                : copy.errSend,
      );
      return;
    }
    setError("");
    // Turnstile aún no ha dado su token (o pide un clic): se espera a la persona.
    if (human.enabled && !human.token) {
      setError(copy.errHuman);
      return;
    }
    send.mutate(
      { ...parsed.data, captcha: human.token ?? undefined },
      {
        onError: (failure) => {
          // Cada token vale una vez: para reintentar hace falta otro.
          human.reset();
          setError(isHumanCheckFailure(failure) ? copy.errHuman : copy.errSend);
        },
      },
    );
  };

  return {
    greet,
    listening,
    listen: () => setListening(true),
    stopListening: () => setListening(false),
    onName,
    onHotel,
    clearError: () => setError(""),
    rooms: ROOM_BUCKETS.map((value) => ({ value, label: copy.roomOptions[value] })),
    error,
    submit,
    sending: send.isPending,
    sent: send.isSuccess,
    humanRef: human.ref,
  };
};
