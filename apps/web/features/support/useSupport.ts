import { useSession } from "@/features/session/useSession";
import { useTranslation } from "@/lib/useTranslation";
import { useExitSupport, useSupportAccessesQuery } from "./useSupportQuery";

/** Capa 2 · la franja del modo soporte: en qué hotel estás y cómo salir. */
export const useSupportBar = () => {
  const session = useSession();
  const exit = useExitSupport();
  return {
    visible: session.support,
    hotelName: session.hotelName,
    exit: () => exit.mutate(),
    exiting: exit.isPending,
  };
};

/** Capa 2 · los accesos de soporte en Ajustes: solo dirección los ve. */
export const useSupportAccesses = () => {
  const session = useSession();
  const { intl } = useTranslation();
  const query = useSupportAccessesQuery({ enabled: session.canEditSettings });
  const moment = new Intl.DateTimeFormat(intl, { dateStyle: "medium", timeStyle: "short" });
  return {
    visible: session.canEditSettings,
    loading: query.isPending,
    rows: (query.data ?? []).map((access) => ({
      id: access.id,
      who: access.actorName,
      started: moment.format(new Date(access.startedAt)),
      ended: access.endedAt ? moment.format(new Date(access.endedAt)) : null,
      changes: access.changes,
    })),
  };
};
