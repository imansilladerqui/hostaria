import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useTranslation } from "@/lib/useTranslation";
import { ROLE_KEYS } from "./roles";
import { useMeQuery } from "./useMeQuery";

/** Capa 2 · lo que la interfaz necesita saber de la sesión, ya masticado. */
export const useSession = () => {
  const { data: me, isPending } = useMeQuery();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const router = useRouter();

  const initials = me?.user.name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const logoutMutation = useMutation({
    meta: { action: "logged_out", success: () => t("nav.loggedOut") },
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      queryClient.clear();
      router.replace("/login");
    },
  });

  return {
    isPending,
    hotelName: me?.hotel?.name ?? "",
    /**
     * Trabaja en un hotel. false solo para un admin de la plataforma sin hotel: su panel es la
     * consola. Mientras carga, se da por hecho que sí: no parpadea el menú.
     */
    hasHotel: me ? me.hotel !== null : true,
    userName: me?.user.name ?? "",
    initials: initials ?? "",
    roleLabel: me?.support
      ? t("support.role")
      : me?.role
        ? t(ROLE_KEYS[me.role])
        : me?.platformAdmin
          ? t("nav.platform")
          : "",
    // Las mismas reglas que la API; aquí solo deciden qué botones se enseñan.
    canEditReservations: me?.role === "owner" || me?.role === "reception",
    /** Catálogo, precios y datos del hotel: solo dirección (igual que @Roles("owner") en la API). */
    canEditSettings: me?.role === "owner",
    /** El hotel terminó la Bienvenida. Sin datos aún, se da por hecho: no parpadea el menú. */
    onboarded: me?.hotel?.onboarded ?? true,
    /** Datos personales de los huéspedes: dirección y recepción (igual que en la API). */
    canSeeGuests: me?.role === "owner" || me?.role === "reception",
    /** Del equipo de hostar.ia: ve la consola de la plataforma. Lo decide la API (404 si no). */
    platformAdmin: me?.platformAdmin ?? false,
    /** Modo soporte: un admin dentro de un hotel ajeno. La franja de arriba lo recuerda. */
    support: me?.support ?? false,
    /** El aviso de la plataforma para todos los paneles. */
    announcement: me?.announcement ?? null,
    logout: () => logoutMutation.mutate(),
    userId: me?.user.id ?? null,
    hotelId: me?.hotel?.id ?? null,
  };
};
