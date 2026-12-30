"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Toaster, toast } from "sonner";
import { track } from "@/lib/analytics";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/feedback";
import { activeT, type Locale, type Messages } from "@/lib/i18n";
import "@/lib/mutationMeta";
import { applyQueryPolicy } from "@/lib/queryPolicy";
import { I18nProvider } from "@/lib/useTranslation";

const isSessionExpired = (error: unknown) => error instanceof ApiError && error.status === 401;

/** Si la sesión caduca a mitad de turno, cualquier petición que reciba 401 lleva al login. */
const onError = (error: unknown) => {
  if (!isSessionExpired(error) || typeof window === "undefined") return;
  window.location.assign("/login");
};

let browserQueryClient: QueryClient | undefined;

const createQueryClient = () => {
  const client = new QueryClient({
    queryCache: new QueryCache({ onError }),
    /*
     * Un solo sitio para confirmar TODAS las acciones: verde con lo que guardó el backend,
     * rojo con el motivo que dio el backend. Ninguna pantalla tiene que acordarse.
     */
    mutationCache: new MutationCache({
      onSuccess: (data, _variables, _context, mutation) => {
        if (!mutation.meta) return;
        toast.success(mutation.meta.success(data));
        // El mismo sitio que confirma la acción la mide: ninguna pantalla puede olvidarse.
        track({ event: "action", action: mutation.meta.action });
      },
      onError: (error) => {
        onError(error);
        if (!isSessionExpired(error)) toast.error(errorMessage(error, activeT));
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Un 4xx no se arregla reintentando; un fallo de red, quizá sí.
        retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      },
    },
  });
  // La caché de cada consulta según su ámbito: el único sitio donde se decide.
  applyQueryPolicy(client);
  return client;
};

/** Un QueryClient por render en el servidor y uno solo en el navegador (guía de Next 16). */
const getQueryClient = () => {
  if (typeof window === "undefined") return createQueryClient();
  browserQueryClient ??= createQueryClient();
  return browserQueryClient;
};

export const Providers = ({
  locale,
  messages,
  children,
}: {
  locale: Locale;
  messages: Messages;
  children: ReactNode;
}) => (
  <I18nProvider locale={locale} messages={messages}>
    <QueryClientProvider client={getQueryClient()}>
      {children}
      {/*
        Abajo a la derecha: el sitio habitual de los avisos de escritorio, lejos de la cabecera y
        los filtros. No se cierran a mano (ni botón ni deslizar): se van solos a los pocos segundos.
      */}
      <Toaster position="bottom-right" richColors swipeDirections={[]} />
    </QueryClientProvider>
  </I18nProvider>
);
