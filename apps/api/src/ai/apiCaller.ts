import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import type { Operation } from "./aiCatalog.js";

export type ApiResult = { status: number; body: unknown };

/**
 * La IA es un usuario más: cada operación que lee o ejecuta pasa por la misma ruta HTTP que usa
 * la pantalla, con la cookie de la persona. Así se aplican, sin copiar nada, su rol, la RLS de
 * su hotel, el modo soporte, las validaciones y el registro, igual que si pulsara el botón.
 *
 * La petición va a la propia app por un servidor interno en 127.0.0.1 (puerto libre), que no
 * se expone fuera de la máquina. Se arranca al iniciar la app, fuera de toda petición: si
 * naciera dentro de una, sus peticiones heredarían la transacción de esa (AsyncLocalStorage).
 */
@Injectable()
export class ApiCaller implements OnApplicationBootstrap, OnModuleDestroy {
  private server: Promise<{ server: Server; port: number }> | null = null;

  constructor(private readonly host: HttpAdapterHost) {}

  onApplicationBootstrap() {
    this.internal();
  }

  private internal() {
    this.server ??= new Promise((resolve) => {
      const server = createServer(this.host.httpAdapter.getInstance());
      server.listen(0, "127.0.0.1", () =>
        resolve({ server, port: (server.address() as AddressInfo).port }),
      );
    });
    return this.server;
  }

  async call(
    operation: Operation,
    input: {
      cookie: string;
      params?: Record<string, string>;
      query?: Record<string, unknown>;
      body?: unknown;
    },
  ): Promise<ApiResult> {
    const { port } = await this.internal();
    const path = operation.path.replace(/\{(\w+)\}/g, (_, name: string) => {
      const value = input.params?.[name] ?? "";
      // «.» y «..» no se escapan y la URL los resolvería: la llamada iría a OTRA ruta que la que
      // ve la persona al confirmar. Un parámetro vacío, igual.
      if (value === "" || value === "." || value === "..") {
        throw new Error(`Parámetro «${name}» no válido`);
      }
      return encodeURIComponent(value);
    });
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(input.query ?? {})) {
      for (const item of Array.isArray(value) ? value : [value]) {
        if (item !== undefined && item !== null) search.append(key, String(item));
      }
    }
    const url = `http://127.0.0.1:${port}${path}${search.size ? `?${search}` : ""}`;
    const hasBody = operation.method !== "GET" && input.body !== undefined;
    const response = await fetch(url, {
      method: operation.method,
      headers: {
        cookie: input.cookie,
        ...(hasBody ? { "content-type": "application/json" } : {}),
      },
      body: hasBody ? JSON.stringify(input.body) : undefined,
    });
    const type = response.headers.get("content-type") ?? "";
    // Un PDF o un Excel no se le lee a la IA: se le da el enlace para que lo ofrezca.
    const body = type.includes("application/json")
      ? await response.json()
      : response.status < 300 && type
        ? { download: `${path}${search.size ? `?${search}` : ""}`, contentType: type }
        : null;
    return { status: response.status, body };
  }

  async onModuleDestroy() {
    if (!this.server) return;
    const { server } = await this.server;
    await new Promise((resolve) => server.close(resolve));
  }
}
