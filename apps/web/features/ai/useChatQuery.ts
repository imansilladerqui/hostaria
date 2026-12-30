import { type AiChatMessage, aiChatMessageSchema } from "@hostaria/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "@/lib/api";
import { defineQuery, useApiQuery } from "@/lib/query";

/**
 * Capa 1 · el chat de hostar.ia: una conversación por persona. Va bajo «ai-actions» para que,
 * al confirmar o descartar una propuesta, el mensaje que la lleva se refresque también.
 */
const chatQuery = defineQuery({
  key: () => ["ai-actions", "chat"],
  fetch: (): Promise<AiChatMessage[]> => api("/ai/chat", { schema: z.array(aiChatMessageSchema) }),
});

export const useChatQuery = () => useApiQuery(chatQuery, undefined);

/** Sin aviso verde: la respuesta aparece en el propio chat. */
export const useSendChat = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (text: string) =>
      api("/ai/chat", { method: "POST", body: { text }, schema: z.array(aiChatMessageSchema) }),
    onSuccess: (pair) =>
      client.setQueryData<AiChatMessage[]>(["ai-actions", "chat"], (thread = []) => [
        ...thread,
        ...pair,
      ]),
  });
};

export const useClearChat = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api("/ai/chat", { method: "DELETE" }),
    onSuccess: () => client.setQueryData(["ai-actions", "chat"], []),
  });
};
