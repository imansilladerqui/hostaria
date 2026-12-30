import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "./useSession";

/**
 * Capa 2 · un admin de la plataforma sin hotel solo tiene la consola (y «Mi cuenta»). Si abre otra pantalla
 * del panel (un enlace guardado, /resumen a mano), va a /plataforma. No es seguridad: la API
 * ya le responde 403 en todo lo que es de un hotel. Es para que no vea pantallas vacías.
 */
export const useNoHotelRedirect = () => {
  const { isPending, hasHotel } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    const allowed = pathname.startsWith("/plataforma") || pathname.startsWith("/mi-cuenta");
    if (!isPending && !hasHotel && !allowed) {
      router.replace("/plataforma");
    }
  }, [isPending, hasHotel, pathname, router]);
};
