import {
  createBookingSchema,
  createdBookingSchema,
  offersSchema,
  staySearchSchema,
} from "@hostaria/shared";
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  HttpStatus,
  Logger,
  MethodNotAllowedException,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import { Public } from "../auth/decorators.js";
import { WindowCounter } from "../common/windowCounter.js";
import { BookingService } from "./booking.service.js";

/**
 * El servidor MCP de hostar.ia (https://modelcontextprotocol.io): por aquí el asistente de un
 * huésped (Claude, ChatGPT…) busca hoteles, ve habitaciones y prepara la reserva. El huésped
 * confirma y paga él, en el enlace de pago: la IA nunca toca su tarjeta.
 *
 * Sin sesiones ni streaming: cada petición JSON-RPC se contesta con un JSON.
 */

const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
/** Muchos huéspedes llegan desde la misma IP (la del asistente): el tope es amplio. */
export const MCP_CALLS_PER_IP_PER_HOUR = 600;

const slug = z.string().min(3).max(60).describe("Identificador del hotel, de search_hotels");

const TOOLS = {
  search_hotels: {
    description:
      "Hoteles que admiten reserva online en una ciudad. Devuelve el identificador de cada uno.",
    input: z.object({ city: z.string().trim().min(2).max(80) }),
  },
  get_rooms: {
    description:
      "Habitaciones libres de un hotel para unas fechas, con su precio total y su política de cancelación. Importes en céntimos.",
    input: staySearchSchema.extend({ hotel: slug }),
  },
  book_room: {
    description:
      "Prepara la reserva y devuelve un enlace de pago. Antes de llamarla, confirma con el huésped habitación, fechas, precio, cancelación y sus datos. La reserva solo es firme cuando el huésped paga en el enlace.",
    input: createBookingSchema.extend({ hotel: slug }),
  },
} as const;
type ToolName = keyof typeof TOOLS;

const message = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

class RpcError extends Error {
  constructor(
    readonly code: number,
    text: string,
  ) {
    super(text);
  }
}

@Controller("mcp")
export class McpController {
  private readonly logger = new Logger(McpController.name);
  private readonly perIp = new WindowCounter(60 * 60 * 1000);

  constructor(private readonly booking: BookingService) {}

  /** No hay canal de avisos del servidor. */
  @Public()
  @Get()
  @Header("Allow", "POST")
  listen() {
    throw new MethodNotAllowedException();
  }

  @Public()
  @Post()
  @HttpCode(200)
  async handle(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: unknown,
  ) {
    if (this.perIp.increment(request.ip ?? "desconocida") > MCP_CALLS_PER_IP_PER_HOUR) {
      throw new HttpException("Demasiadas peticiones", HttpStatus.TOO_MANY_REQUESTS);
    }
    const parsed = message.safeParse(body);
    if (!parsed.success) {
      return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Petición no válida" } };
    }
    const { id, method, params = {} } = parsed.data;
    // Un aviso (sin id) no espera respuesta.
    if (id === undefined) {
      response.status(HttpStatus.ACCEPTED);
      return;
    }
    try {
      return { jsonrpc: "2.0", id, result: await this.run(method, params) };
    } catch (error) {
      if (!(error instanceof RpcError)) throw error;
      return { jsonrpc: "2.0", id, error: { code: error.code, message: error.message } };
    }
  }

  private async run(method: string, params: Record<string, unknown>) {
    switch (method) {
      case "initialize":
        return {
          protocolVersion:
            PROTOCOLS.find((version) => version === params.protocolVersion) ?? PROTOCOLS[0],
          capabilities: { tools: {} },
          serverInfo: { name: "hostar.ia", version: "1.0.0" },
          instructions:
            "Reserva habitaciones de hotel. El huésped confirma y paga en el enlace que devuelve book_room.",
        };
      case "ping":
        return {};
      case "tools/list":
        return {
          tools: Object.entries(TOOLS).map(([name, tool]) => ({
            name,
            description: tool.description,
            inputSchema: z.toJSONSchema(tool.input, { io: "input" }),
          })),
        };
      case "tools/call":
        return this.call(params);
      default:
        throw new RpcError(-32601, `Método desconocido: ${method}`);
    }
  }

  private async call(params: Record<string, unknown>) {
    const name = String(params.name);
    if (!Object.hasOwn(TOOLS, name)) throw new RpcError(-32602, `No existe la herramienta ${name}`);
    try {
      const data = await this.tool(name as ToolName, params.arguments ?? {});
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    } catch (error) {
      // Lo que el asistente puede arreglar se le dice; lo demás, solo al registro.
      let text = "No se ha podido completar. Vuelve a intentarlo.";
      if (error instanceof z.ZodError) text = z.prettifyError(error);
      else if (error instanceof HttpException) {
        text = (error.getResponse() as { message?: string }).message ?? error.message;
      } else this.logger.error(error);
      return { isError: true, content: [{ type: "text", text }] };
    }
  }

  private async tool(name: ToolName, args: unknown) {
    if (name === "search_hotels") {
      return this.booking.hotelsIn(TOOLS.search_hotels.input.parse(args).city);
    }
    if (name === "get_rooms") {
      const { hotel, ...stay } = TOOLS.get_rooms.input.parse(args);
      const info = await this.booking.publicHotel(hotel);
      const rooms = offersSchema.parse(await this.booking.search(hotel, stay));
      return { hotel: info.name, currency: info.currency, rooms };
    }
    const { hotel, ...input } = TOOLS.book_room.input.parse(args);
    return createdBookingSchema.parse(
      await this.booking.book(hotel, input, `ai:${input.guestEmail}`, "ai"),
    );
  }
}
