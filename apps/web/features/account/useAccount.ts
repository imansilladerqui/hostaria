import { newHotelSchema, updateMeSchema } from "@hostaria/shared";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import {
  useCreateHotel,
  useMyHotelsQuery,
  useSwitchHotel,
} from "@/features/myHotels/useMyHotelsQuery";
import { ROLE_KEYS } from "@/features/session/roles";
import { useMeQuery } from "@/features/session/useMeQuery";
import { useSession } from "@/features/session/useSession";
import { type FieldErrors, parseForm } from "@/lib/form";
import { useDirtyForm } from "@/lib/useDirtyForm";
import { useTranslation } from "@/lib/useTranslation";
import { useUpdateLocale, useUpdateName } from "./useAccountQuery";

const nameSchema = updateMeSchema.options[1];

/**
 * Capa 2 · «Mi cuenta»: lo que es de la persona y no del hotel. Hoy, quién eres, en qué
 * hoteles tienes rol y tu idioma. Mañana, la contraseña y los avisos. Entra cualquier rol.
 */
export const useAccount = () => {
  const me = useMeQuery();
  const session = useSession();
  // Un admin sin hotel no tiene hoteles que listar; en modo soporte, el hotel no es suyo.
  const hotels = useMyHotelsQuery({ enabled: session.hasHotel && !session.support });
  const updateLocale = useUpdateLocale();
  const updateName = useUpdateName();
  const nameForm = useDirtyForm();
  const [nameErrors, setNameErrors] = useState<FieldErrors<"firstName" | "lastName">>({});
  const switchHotel = useSwitchHotel();
  const createHotel = useCreateHotel();
  const [adding, setAdding] = useState(false);
  const [hotelErrors, setHotelErrors] = useState<
    FieldErrors<"name" | "legalName" | "taxId" | "address">
  >({});
  const router = useRouter();
  const { t } = useTranslation();

  const saveName = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const parsed = parseForm(nameSchema, Object.fromEntries(new FormData(form)), {}, t);
    if (!parsed.ok) {
      setNameErrors(parsed.errors);
      return;
    }
    setNameErrors({});
    updateName.mutate(parsed.data, { onSuccess: () => nameForm.sync(form) });
  };

  /** Otro hotel: el mismo alta (datos fiscales) y, después, su Bienvenida con la misma IA. */
  const submitHotel = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseForm(
      newHotelSchema,
      Object.fromEntries(new FormData(event.currentTarget)),
      {},
      t,
    );
    if (!parsed.ok) {
      setHotelErrors(parsed.errors);
      return;
    }
    setHotelErrors({});
    createHotel.mutate(parsed.data, {
      onSuccess: () => {
        setAdding(false);
        router.push("/bienvenida");
      },
    });
  };

  return {
    loading: me.isPending,
    name: me.data?.user.name ?? "",
    email: me.data?.user.email ?? "",
    firstName: me.data?.user.firstName ?? "",
    lastName: me.data?.user.lastName ?? "",
    nameErrors,
    saveName,
    nameForm: nameForm.form,
    nameChanged: nameForm.dirty,
    savingName: updateName.isPending,
    initials: session.initials,
    hotels: (hotels.data ?? []).map((hotel) => ({
      id: hotel.id,
      name: hotel.name,
      role: t(ROLE_KEYS[hotel.role]),
      current: hotel.current,
      // Ajustes del hotel es solo de dirección, igual que @Roles("owner") en la API.
      canEditSettings: hotel.role === "owner",
    })),
    /** Los ajustes son del hotel activo: si es otro, primero cambia de hotel. */
    openSettings: (hotelId: string, current: boolean) => {
      if (current) return router.push("/ajustes");
      switchHotel.mutate(hotelId, { onSuccess: () => router.push("/ajustes") });
    },
    switching: switchHotel.isPending,
    // Abrir otro hotel es cosa de dirección, igual que @Roles("owner") en la API.
    canAddHotel: me.data?.role === "owner" && !session.support,
    addingHotel: adding,
    openAddHotel: () => {
      setHotelErrors({});
      setAdding(true);
    },
    closeAddHotel: () => setAdding(false),
    hotelErrors,
    submitHotel,
    creatingHotel: createHotel.isPending,
    savingLocale: updateLocale.isPending,
    saveLocale: (locale: "es" | "en") => updateLocale.mutate(locale),
    logout: session.logout,
  };
};
