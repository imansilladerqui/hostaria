import { Logger } from "@nestjs/common";

/**
 * ¿Lo manda una persona? El formulario público de alta pide una prueba antes de guardar nada.
 * Hoy, Cloudflare Turnstile: la casilla anti-bots casi siempre invisible. El navegador consigue
 * un token y la API lo valida aquí, con su secreto, contra Cloudflare. Cada token vale una vez.
 */
export interface HumanCheck {
  verify(token: string | undefined, ip: string): Promise<boolean>;
}

export const HUMAN_CHECK = Symbol("HUMAN_CHECK");

export class TurnstileCheck implements HumanCheck {
  private readonly logger = new Logger("Turnstile");

  constructor(
    private readonly secret: string,
    private readonly baseUrl = "https://challenges.cloudflare.com",
  ) {}

  async verify(token: string | undefined, ip: string): Promise<boolean> {
    if (!token) return false;
    const body = new URLSearchParams({ secret: this.secret, response: token });
    if (ip !== "desconocida") body.set("remoteip", ip);
    try {
      const response = await fetch(`${this.baseUrl}/turnstile/v0/siteverify`, {
        method: "POST",
        body,
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`Cloudflare respondió ${response.status}`);
      const result = (await response.json()) as { success?: boolean; "error-codes"?: string[] };
      if (result.success !== true) {
        this.logger.warn(`Prueba no superada: ${(result["error-codes"] ?? []).join(", ")}`);
      }
      return result.success === true;
    } catch (error) {
      // Si Cloudflare no contesta, no se guarda: mejor que la persona reintente que abrir la
      // puerta a los bots mientras dura la caída.
      this.logger.error(`No se pudo comprobar con Cloudflare: ${(error as Error).message}`);
      return false;
    }
  }
}

/**
 * Sin TURNSTILE_SECRET_KEY no se pide la prueba: los tests y un local sin configurar. En
 * producción la clave es obligatoria (la API no arranca sin ella).
 */
export class NoHumanCheck implements HumanCheck {
  async verify(): Promise<boolean> {
    return true;
  }
}
