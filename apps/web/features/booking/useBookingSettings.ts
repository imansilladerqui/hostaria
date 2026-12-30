import { updateBookingSettingsSchema } from "@hostaria/shared";
import { useState } from "react";
import {
  useBookingSettingsQuery,
  useConnectPayments,
  useSaveBookingSettings,
} from "./useBookingQuery";

/** Capa 2 · activar la reserva online: cobros, dirección y ciudad. */
export const useBookingSettings = (canEdit: boolean) => {
  const query = useBookingSettingsQuery({ enabled: canEdit });
  const save = useSaveBookingSettings();
  const connect = useConnectPayments();
  const [edited, setEdited] = useState<{ enabled: boolean; slug: string; city: string } | null>(
    null,
  );
  const [invalid, setInvalid] = useState<string[]>([]);
  const data = query.data;
  const values = edited ?? {
    enabled: data?.enabled ?? false,
    slug: data?.slug ?? "",
    city: data?.city ?? "",
  };
  return {
    data,
    values,
    invalid,
    set: (change: Partial<typeof values>) => setEdited({ ...values, ...change }),
    saving: save.isPending,
    save: () => {
      const parsed = updateBookingSettingsSchema.safeParse(values);
      setInvalid(parsed.success ? [] : parsed.error.issues.map((issue) => String(issue.path[0])));
      if (parsed.success) save.mutate(parsed.data, { onSuccess: () => setEdited(null) });
    },
    connect: () => connect.mutate(),
    connecting: connect.isPending || connect.isSuccess,
  };
};
