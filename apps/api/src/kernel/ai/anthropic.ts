import Anthropic from "@anthropic-ai/sdk";
import { HttpException, HttpStatus, Logger } from "@nestjs/common";
import { type Block, ModelClient, type ModelMessage, type ModelRequest } from "./model.js";

/** The model hostar.ia has always used: fast and cheap enough for questions about a hotel. */
export const MODEL = "claude-haiku-5-5";
const MAX_OUTPUT_TOKENS = 16_000;
const TIMEOUT_MS = 60_000;

const toParam = (block: Block): Anthropic.ContentBlockParam => {
  if (block.type === "tool_result") {
    const { toolUseId, content, isError } = block;
    return { type: "tool_result", tool_use_id: toolUseId, content, is_error: isError };
  }
  return block;
};

/** A turn of this same question goes back exactly as it came, with the model's reasoning. */
const toMessage = ({ role, content, raw }: ModelMessage): Anthropic.MessageParam => ({
  role,
  content: raw ? (raw as Anthropic.ContentBlockParam[]) : content.map(toParam),
});

const fromBlock = (block: Anthropic.ContentBlock): Block[] => {
  if (block.type === "text") return [{ type: "text", text: block.text }];
  if (block.type !== "tool_use") return [];
  const input = block.input as Record<string, unknown>;
  return [{ type: "tool_use", id: block.id, name: block.name, input }];
};

const STOPS = { tool_use: "tool_use", refusal: "refusal", max_tokens: "max_tokens" } as const;

export class AnthropicModelClient extends ModelClient {
  private readonly logger = new Logger(AnthropicModelClient.name);
  private readonly client: Anthropic;

  constructor(apiKey: string, options: { baseURL?: string; maxRetries?: number } = {}) {
    super();
    this.client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, ...options });
  }

  get ready() {
    return true;
  }

  private send(params: Anthropic.MessageCreateParamsNonStreaming, onText?: (d: string) => void) {
    if (!onText) return this.client.messages.create(params);
    return this.client.messages.stream(params).on("text", onText).finalMessage();
  }

  async complete({ system, tools, messages }: ModelRequest, onText?: (delta: string) => void) {
    const response = await this.send(
      {
        model: MODEL,
        max_tokens: MAX_OUTPUT_TOKENS,
        // Instructions and tools are the same for everyone, so they are cached; so is the talk.
        cache_control: { type: "ephemeral" },
        system: [
          { type: "text", text: system.fixed, cache_control: { type: "ephemeral" } },
          // An empty block is refused.
          ...(system.context ? [{ type: "text" as const, text: system.context }] : []),
        ],
        tools: tools.map(({ name, description, inputSchema }) => ({
          name,
          description,
          input_schema: inputSchema as Anthropic.Tool.InputSchema,
        })),
        output_config: { effort: "medium" },
        messages: messages.map(toMessage),
      },
      onText,
    ).catch((error: unknown) => {
      // Status and type only: an error body can repeat what was sent.
      const why = error instanceof Anthropic.APIError ? `${error.status} ${error.name}` : "unknown";
      this.logger.error(`The model did not answer: ${why}`);
      throw new HttpException(
        {
          code: "assistantUnavailable",
          message: "The assistant cannot answer right now. Try again in a moment.",
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    });
    const { usage, stop_reason } = response;
    return {
      model: response.model,
      content: response.content.flatMap(fromBlock),
      raw: response.content,
      stop: STOPS[stop_reason as keyof typeof STOPS] ?? ("end" as const),
      usage: {
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        cacheReadTokens: usage.cache_read_input_tokens ?? 0,
        cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
      },
    };
  }
}
