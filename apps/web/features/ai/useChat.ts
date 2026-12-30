import { type DragEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { useSession } from "@/features/session/useSession";
import { useTranslation } from "@/lib/useTranslation";
import { TONE, withExpiry } from "./useAiHistory";
import { useRejectAiAction } from "./useAiQuery";
import { useChatQuery, useClearChat, useSendChat } from "./useChatQuery";
import { useImportFlow } from "./useImportReservations";
import { useTwoStepConfirm } from "./useTwoStepConfirm";

/** Hojas de cálculo que entiende la importación. */
const SHEET = /\.(xlsx|xls|csv|tsv|txt)$/i;

const SUGGESTIONS = [
  "ai.chat.ask.occupancy",
  "ai.chat.ask.arrivals",
  "ai.chat.ask.unassigned",
] as const;

/**
 * Capa 2 · el chat de hostar.ia. Se pregunta en lenguaje normal; si la IA propone un cambio,
 * se confirma o descarta en el propio mensaje. Nada se aplica sin ese «sí».
 */
export const useChat = (question: string | null) => {
  const session = useSession();
  const { t, intl } = useTranslation();
  const thread = useChatQuery();
  const send = useSendChat();
  const clear = useClearChat();
  const confirm = useTwoStepConfirm();
  const reject = useRejectAiAction();
  // Si llega desde una tarjeta, la duda ya viene escrita; se envía al pulsar, no sola.
  const [draft, setDraft] = useState(question ?? "");
  // La pregunta que se acaba de enviar: se ve ya, mientras la IA contesta.
  const [asking, setAsking] = useState<string | null>(null);
  const [attachProblem, setAttachProblem] = useState<string | null>(null);
  const importer = useImportFlow();
  const end = useRef<HTMLDivElement>(null);
  const time = new Intl.DateTimeFormat(intl, { hour: "2-digit", minute: "2-digit" });
  const canDecide = session.canEditReservations;

  const messages = (thread.data ?? []).map((message) => {
    const action = message.action ? withExpiry(message.action) : null;
    return {
      id: message.id,
      mine: message.role === "user",
      text: message.text,
      time: time.format(new Date(message.createdAt)),
      action: action && {
        changes: action.calls.map((call) => call.summary),
        status: t(`assistant.status.${action.status}`),
        tone: TONE[action.status],
        open: action.status === "proposed" && canDecide,
        busy: confirm.pending || reject.isPending,
        ...confirm.forProposal(action),
        reject: () => reject.mutate(action.id),
      },
    };
  });

  const ask = (text: string) => {
    const clean = text.trim();
    if (!clean || send.isPending) return;
    setAsking(clean);
    setDraft("");
    send.mutate(clean, {
      onSettled: () => setAsking(null),
      // Lo escrito no se pierde: si hoy no quedan preguntas, sirve para mañana.
      onError: () => setDraft((typed) => typed || clean),
    });
  };

  /**
   * Lo que se adjunta o se suelta en el chat: hojas de cálculo (Excel, CSV), que abren el
   * asistente de importación con ellas, solo para dirección.
   */
  const attach = (picked: FileList | null | undefined) => {
    const files = Array.from(picked ?? []);
    if (!files.length) return;
    setAttachProblem(null);
    const sheets = files.filter((file) => SHEET.test(file.name));
    if (!sheets.length) return setAttachProblem(t("ai.chat.attachType"));
    if (!importer.visible) return setAttachProblem(t("ai.chat.importOwnerOnly"));
    importer.openWith(sheets);
  };

  // Lo último, siempre a la vista.
  const count = messages.length;
  useEffect(() => {
    if (count || asking) end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [count, asking]);

  return {
    loading: thread.isPending,
    messages,
    asking,
    end,
    draft,
    setDraft,
    submit: (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      ask(draft);
    },
    canSend: Boolean(draft.trim()) && !send.isPending,
    sending: send.isPending,
    attach,
    drop: (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      attach(event.dataTransfer.files);
    },
    attachProblem,
    importer,
    suggestions: SUGGESTIONS.map((key) => ({ label: t(key), ask: () => ask(t(key)) })),
    canClear: count > 0,
    clear: () => clear.mutate(),
    clearing: clear.isPending,
  };
};

export type ChatState = ReturnType<typeof useChat>;
