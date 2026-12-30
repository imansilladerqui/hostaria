import { DRAFT_PURPOSES, type DraftPurpose, type MessageDraft } from "@hostaria/shared";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/features/session/useSession";
import { useTranslation } from "@/lib/useTranslation";
import { useDraftMessage } from "./useAiQuery";

/**
 * Capa 2 · un borrador de mensaje al huésped. La IA lo redacta, recepción lo retoca y lo copia
 * a su correo o WhatsApp. hostar.ia no envía nada: quien firma el mensaje es el hotel.
 */
export const useMessageDraft = (reservationId: string) => {
  const session = useSession();
  const { t, locale } = useTranslation();
  const draft = useDraftMessage(reservationId);
  const [purpose, setPurpose] = useState<DraftPurpose>("welcome");
  const [language, setLanguage] = useState<"es" | "en">(locale === "en" ? "en" : "es");
  const [text, setText] = useState<MessageDraft | null>(null);

  return {
    visible: session.canEditReservations,
    purposes: DRAFT_PURPOSES.map((value) => ({ value, label: t(`assistant.draft.${value}`) })),
    purpose,
    setPurpose,
    language,
    setLanguage,
    writing: draft.isPending,
    draft: text,
    write: () => draft.mutate({ purpose, language }, { onSuccess: setText }),
    edit: (field: keyof MessageDraft, value: string) =>
      setText((current) => (current ? { ...current, [field]: value } : current)),
    copy: async () => {
      if (!text) return;
      await navigator.clipboard.writeText(`${text.subject}\n\n${text.body}`);
      toast.success(t("assistant.draft.copied"));
    },
    clear: () => setText(null),
  };
};
