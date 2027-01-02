import { HttpException, HttpStatus, Injectable, Logger } from "@nestjs/common";
import { z } from "zod";
import { type Block, ModelClient, type ModelMessage } from "../../kernel/ai/model.js";
import { PersonalData } from "../../kernel/ai/privacy.js";
import { type Recording, Tracer } from "../../kernel/ai/trace.js";
import type { Actor } from "../../kernel/http/actor.js";
import { McpRegistry, type Tool } from "../../kernel/mcp/registry.js";
import { WindowCounter } from "../../kernel/windowCounter.js";
import { StaysService } from "../hotels/index.js";
import { ConversationsService } from "./conversations.service.js";
import { FORM_TOOLS, type Form, type OpenForm, openNotice, REPLACED } from "./forms.js";
import { MemoriesService } from "./memories.service.js";
import { context, FIXED, remembered } from "./prompt.js";

const MAX_QUESTIONS_PER_HOUR = 60;
/** Calls to the model for one question: enough to look several things up, never endless. */
const MAX_STEPS = 6;
/** A longer answer from a tool is cut: it would be paid for again on every step. */
const MAX_TOOL_CHARS = 12_000;

/** Told the answer while it is written. `reset`: what was told was not the answer after all. */
export type Listener = { text: (delta: string) => void; reset: () => void };

/**
 * Puts the hidden data back into words that arrive in pieces. A label has no spaces, so only whole
 * words are let through: a label cut in half is never shown.
 */
const inWords = (privacy: PersonalData, listener: Listener): Listener => {
  let held = "";
  return {
    text: (delta) => {
      held += delta;
      const whole = /^[\s\S]*\s/.exec(held)?.[0];
      if (!whole) return;
      held = held.slice(whole.length);
      listener.text(privacy.showText(whole));
    },
    reset: () => {
      held = "";
      listener.reset();
    },
  };
};

const textOf = (content: Block[]) =>
  content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("\n")
    .trim();

const asData = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

/**
 * The tools this chat may use: those of one hotel. None changes anything by itself: a tool that is
 * not read-only only proposes. The hotel is set by us and taken out of what the model sees, so
 * nothing it reads can send it to another.
 */
const offered = (tools: Tool[]) =>
  tools
    .filter((tool) => "hotelId" in tool.inputSchema && !REPLACED.includes(tool.name))
    .map((tool) => {
      const { hotelId: _, ...rest } = tool.inputSchema;
      const input = z.object(rest);
      return { ...tool, input, schema: z.toJSONSchema(input, { io: "input" }) };
    });

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  private readonly asked = new WindowCounter(60 * 60 * 1000);

  constructor(
    private readonly model: ModelClient,
    private readonly registry: McpRegistry,
    private readonly stays: StaysService,
    private readonly conversations: ConversationsService,
    private readonly tracer: Tracer,
    private readonly memories: MemoriesService,
  ) {}

  /** Only for the people of the hotel. */
  private async who(actor: Actor, hotelId: string) {
    await this.stays.access(actor, hotelId);
    return { userId: actor.user.id, hotelId };
  }

  async overview(actor: Actor, hotelId: string) {
    const who = await this.who(actor, hotelId);
    const { name } = await this.stays.hotel(hotelId);
    const conversations = await this.conversations.list(who);
    const memories = await this.memories.list(actor, hotelId);
    const off = await this.tracer.isOff(hotelId);
    return { name, ready: this.model.ready && !off, off, conversations, memories };
  }

  /** What the menu asks: whether to offer the assistant for this hotel at all. */
  async status(actor: Actor, hotelId: string) {
    await this.who(actor, hotelId);
    return { off: await this.tracer.isOff(hotelId) };
  }

  async messages(actor: Actor, hotelId: string, id: string) {
    return this.conversations.messages(await this.who(actor, hotelId), id);
  }

  async remove(actor: Actor, hotelId: string, id: string) {
    await this.conversations.remove(await this.who(actor, hotelId), id);
  }

  async ask(
    actor: Actor,
    hotelId: string,
    { text, conversationId, form }: { text: string; conversationId?: string; form?: OpenForm },
    listener?: Listener,
  ) {
    const who = await this.who(actor, hotelId);
    if (this.asked.increment(actor.user.id) > MAX_QUESTIONS_PER_HOUR) {
      throw new HttpException(
        { code: "tooMany", message: "Too many questions in a row. Try again later." },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const history = conversationId ? await this.conversations.recent(who, conversationId) : [];
    const privacy = new PersonalData(await this.stays.guestNames(hotelId));
    const said = (role: ModelMessage["role"], content: string): ModelMessage => ({
      role,
      content: [{ type: "text", text: privacy.hideText(content) }],
    });
    const messages = [
      ...history.map(({ role, content }) => said(role, content)),
      said("user", text),
    ];
    const thought = await this.tracer.run(
      { source: "staff", hotelId, userId: actor.user.id },
      (trace) => {
        const heard = listener && inWords(privacy, listener);
        return this.think(actor, hotelId, messages, privacy, trace, form, heard);
      },
    );
    const answer = privacy.showText(thought.answer);
    const id = await this.conversations.add(who, conversationId, text, answer);
    return { conversationId: id, answer, form: thought.form };
  }

  /** The model asks for what it needs, we fetch it, until it can answer. */
  private async think(
    actor: Actor,
    hotelId: string,
    messages: ModelMessage[],
    privacy: PersonalData,
    trace: Recording,
    onScreen?: OpenForm,
    listener?: Listener,
  ) {
    const who = { userId: actor.user.id, hotelId };
    const tools = offered(
      this.registry.tools({ ...actor, channel: "ai", clientName: "hostar.ia" }),
    );
    const notes = (await this.memories.list(actor, hotelId)).map(({ note }) => note);
    const hotel = await this.stays.hotel(hotelId);
    const system = {
      fixed: FIXED,
      context:
        context(hotel) +
        (await this.lookedUp(tools, hotelId, hotel.today, privacy)) +
        remembered(notes.map((note) => privacy.hideText(note))) +
        (onScreen ? openNotice(onScreen) : ""),
    };
    const definitions = [
      ...tools.map(({ name, description, schema }) => ({ name, description, inputSchema: schema })),
      ...FORM_TOOLS.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      })),
    ];
    let form: Form | undefined;
    const said = (answer: string) => ({ answer, form });

    for (let step = 0; step < MAX_STEPS; step++) {
      let told = false;
      const hear =
        listener &&
        ((delta: string) => {
          told = true;
          listener.text(delta);
        });
      const reply = await trace.ask(() =>
        this.model.complete({ system, tools: definitions, messages }, hear),
      );
      // What came before looking something up, or before refusing, is not the answer.
      if (told && (reply.stop === "tool_use" || reply.stop === "refusal")) listener?.reset();
      const calls = reply.content.flatMap((block) => (block.type === "tool_use" ? [block] : []));
      await this.conversations.record(who, reply.model, calls.length, reply.usage);
      if (reply.stop === "refusal") {
        trace.outcome = "refused";
        return said("I can't help with that.");
      }
      if (reply.stop !== "tool_use") {
        return said(textOf(reply.content) || "I have no answer for that. Try asking another way.");
      }
      const results: Block[] = [];
      for (const call of calls) {
        const opener = FORM_TOOLS.find((each) => each.name === call.name);
        const tool = tools.find((each) => each.name === call.name);
        // A name the model made up could say anything: it is not kept.
        const name = opener?.name ?? tool?.name ?? "unknown";
        const result = await trace.use(name, async () => {
          if (!opener) return this.use(tool, call.input, hotelId, privacy);
          const opened = await this.open(opener, privacy.show(call.input), hotelId);
          if (typeof opened === "string") {
            return { content: privacy.hideText(opened), isError: true };
          }
          form = opened;
          return { content: "The form is on the screen, waiting for them.", isError: false };
        });
        results.push({ type: "tool_result", toolUseId: call.id, ...result });
      }
      messages.push(
        { role: "assistant", content: reply.content, raw: reply.raw },
        { role: "user", content: results },
      );
    }
    trace.outcome = "tooManySteps";
    return said("That took too many steps. Ask for something narrower.");
  }

  /**
   * What is asked most, fetched before asking the model: it then answers in one call instead of
   * two. Through the same tools, so with the same permissions and the same data hidden.
   */
  private async lookedUp(
    tools: ReturnType<typeof offered>,
    hotelId: string,
    today: string,
    privacy: PersonalData,
  ) {
    const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
    const look = (name: string, input: Record<string, string>) =>
      this.use(
        tools.find((tool) => tool.name === name),
        input,
        hotelId,
        privacy,
      );
    const [stays, free] = await Promise.all([
      look("find_bookings", { from: today, to: tomorrow }),
      look("find_free_rooms", { checkIn: today, checkOut: tomorrow }),
    ]);
    const part = (title: string, result: { content: string; isError: boolean }) =>
      result.isError ? "" : `\n${title}: ${result.content}`;
    return (
      part(`Stays touching ${today} and ${tomorrow}`, stays) +
      part("Rooms free tonight", free) +
      "\n"
    );
  }

  /** The form to show, or why it cannot be. */
  private async open(
    opener: (typeof FORM_TOOLS)[number],
    input: Record<string, unknown>,
    hotelId: string,
  ): Promise<Form | string> {
    const parsed = opener.input.safeParse(input);
    if (!parsed.success) return z.prettifyError(parsed.error);
    if (opener.name === "open_memory_form") {
      const { note } = parsed.data as { note: string };
      return (await this.memories.problem(hotelId, note)) ?? { kind: "memory", note };
    }
    if (opener.name === "open_booking_form") {
      return { kind: "booking", ...(parsed.data as object) };
    }
    const filled = parsed.data as Omit<Extract<Form, { kind: "checkIn" }>, "kind">;
    const stay = await this.stays.find(hotelId, filled.bookingId);
    const { today } = await this.stays.hotel(hotelId);
    if (!stay) return "There is no such booking.";
    if (stay.status !== "confirmed") return "Only a confirmed booking can check in.";
    if (stay.checkIn > today) return "Their check-in day has not come.";
    if (stay.checkOut <= today) return "Their stay is already over.";
    return { kind: "checkIn", ...filled };
  }

  private async use(
    tool: ReturnType<typeof offered>[number] | undefined,
    input: Record<string, unknown>,
    hotelId: string,
    privacy: PersonalData,
  ) {
    if (!tool) return { content: "There is no such tool.", isError: true };
    const parsed = tool.input.safeParse(privacy.show(input));
    if (!parsed.success) return { content: z.prettifyError(parsed.error), isError: true };
    try {
      const result = await tool.run({ ...parsed.data, hotelId });
      const raw = result.content.map((part) => part.text).join("\n");
      // Data comes as JSON; a refusal, as a sentence.
      const text = result.isError
        ? privacy.hideText(raw)
        : JSON.stringify(privacy.hide(asData(raw)));
      const content =
        text.length > MAX_TOOL_CHARS
          ? `${text.slice(0, MAX_TOOL_CHARS)}\n[cut: ask for less]`
          : text;
      return { content, isError: result.isError ?? false };
    } catch (error) {
      // The reason stays in our log.
      this.logger.error(`Tool ${tool.name} failed`, error instanceof Error ? error.stack : error);
      return { content: "That could not be looked up.", isError: true };
    }
  }
}
