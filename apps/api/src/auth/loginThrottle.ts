import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { apiError } from "../common/apiError.js";
import { WindowCounter } from "../common/windowCounter.js";

/**
 * Freno a quien prueba contraseñas. Solo cuentan los intentos FALLIDOS, por dos llaves:
 * - el email: protege una cuenta concreta aunque el atacante cambie de IP;
 * - la IP: frena a quien prueba una contraseña común contra muchos emails.
 * Pasado el límite, 429 hasta que la ventana caduca. Un login correcto limpia su email.
 *
 * Cuenta con `WindowCounter`, la misma pieza que los demás frenos.
 */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILURES_PER_EMAIL = 5;
export const MAX_FAILURES_PER_IP = 20;
@Injectable()
export class LoginThrottle {
  private readonly failures: WindowCounter;

  constructor(now: () => number = Date.now) {
    this.failures = new WindowCounter(LOGIN_WINDOW_MS, now);
  }

  /** Lanza 429 si el email o la IP ya agotaron sus intentos. */
  assertAllowed(email: string, ip: string) {
    const blocked = [
      this.blockedFor(`email:${email.toLowerCase()}`, MAX_FAILURES_PER_EMAIL),
      this.blockedFor(`ip:${ip}`, MAX_FAILURES_PER_IP),
    ].find((ms) => ms > 0);
    if (blocked) {
      const minutes = Math.ceil(blocked / 60_000);
      throw new HttpException(
        apiError(
          "tooManyAttempts",
          `Demasiados intentos fallidos. Vuelve a probar en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`,
          { minutes },
        ),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordFailure(email: string, ip: string) {
    this.failures.increment(`email:${email.toLowerCase()}`);
    this.failures.increment(`ip:${ip}`);
  }

  recordSuccess(email: string) {
    this.failures.reset(`email:${email.toLowerCase()}`);
  }

  /** Milisegundos que le quedan de bloqueo a esa llave (0 = puede intentarlo). */
  private blockedFor(key: string, max: number) {
    return this.failures.count(key) >= max ? this.failures.remainingMs(key) : 0;
  }
}
