import { HttpException, HttpStatus } from "@nestjs/common";

export type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; toolUseId: string; content: string; isError: boolean };

export type ModelMessage = {
  role: "user" | "assistant";
  content: Block[];
  /** The turn as the provider gave it, to send back untouched. */
  raw?: unknown;
};

export type ModelRequest = {
  /** Instructions that never change, then what does: providers reuse the unchanged beginning. */
  system: { fixed: string; context: string };
  tools: { name: string; description: string; inputSchema: object }[];
  messages: ModelMessage[];
};

export type Usage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

export type ModelReply = {
  model: string;
  content: Block[];
  raw?: unknown;
  stop: "end" | "tool_use" | "max_tokens" | "refusal";
  usage: Usage;
};

/** The only thing the app knows about a model: a provider is one class. */
export abstract class ModelClient {
  abstract get ready(): boolean;
  /** With `onText`, the words are handed over as they are written, before the reply is whole. */
  abstract complete(request: ModelRequest, onText?: (delta: string) => void): Promise<ModelReply>;
}

export class MissingModelClient extends ModelClient {
  get ready() {
    return false;
  }

  async complete(): Promise<ModelReply> {
    throw new HttpException(
      { code: "assistantNotSetUp", message: "The assistant is not connected to a model yet." },
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
}
