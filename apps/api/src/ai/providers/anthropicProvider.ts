import Anthropic from "@anthropic-ai/sdk";
import { recordUsage } from "../aiMeter.js";
import type { Provider, ToolSpec, Turn } from "./modelClient.js";
import { ProviderStop, plainSchema } from "./providerShared.js";

type Block = Anthropic.Beta.BetaContentBlockParam;

const toMessages = (turns: Turn[]): Anthropic.Beta.BetaMessageParam[] =>
  turns.map((turn): Anthropic.Beta.BetaMessageParam => {
    if (turn.role === "user") return { role: "user", content: turn.text };
    if (turn.role === "tool") {
      return {
        role: "user",
        content: turn.results.map(
          (result): Block => ({
            type: "tool_result",
            tool_use_id: result.id,
            content: result.output,
          }),
        ),
      };
    }
    // Dentro del bucle se reenvía el turno tal cual llegó (con su razonamiento); el historial
    // guardado solo tiene texto.
    if (turn.raw) return { role: "assistant", content: turn.raw as Block[] };
    return { role: "assistant", content: turn.text || "…" };
  });

const toTools = (tools: ToolSpec[]): Anthropic.Beta.BetaTool[] =>
  tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.inputSchema as Anthropic.Beta.BetaTool.InputSchema,
  }));

const textOf = (content: Anthropic.Beta.BetaContentBlock[]) =>
  content
    .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();

export const anthropicProvider = (
  apiKey: string,
  model: string,
  options: { baseURL?: string } = {},
): Provider => {
  const client = new Anthropic({ apiKey, ...options });
  return {
    async turn({ system, turns, tools }) {
      const response = await client.beta.messages.create({
        model,
        max_tokens: 16000,
        // Las instrucciones y las herramientas no cambian entre preguntas: se cachean.
        cache_control: { type: "ephemeral" },
        system,
        tools: toTools(tools),
        tool_choice: { type: "auto" },
        output_config: { effort: "medium" },
        messages: toMessages(turns),
      });
      recordUsage(response.usage);
      if (response.stop_reason === "refusal") {
        return { text: "No puedo ayudarte con eso.", calls: [] };
      }
      if (response.stop_reason !== "end_turn" && response.stop_reason !== "tool_use") {
        throw new ProviderStop(response.stop_reason);
      }
      const calls =
        response.stop_reason === "tool_use"
          ? response.content
              .filter(
                (block): block is Anthropic.Beta.BetaToolUseBlock => block.type === "tool_use",
              )
              .map((block) => ({ id: block.id, name: block.name, input: block.input }))
          : [];
      return { text: textOf(response.content), calls, raw: response.content };
    },

    async json({ system, text, schema }) {
      const response = await client.beta.messages.create({
        model,
        max_tokens: 4000,
        system,
        output_config: {
          effort: "low",
          format: { type: "json_schema", schema: plainSchema(schema) },
        },
        messages: [{ role: "user", content: text }],
      });
      recordUsage(response.usage);
      if (response.stop_reason !== "end_turn") throw new ProviderStop(response.stop_reason);
      return JSON.parse(textOf(response.content));
    },
  };
};
