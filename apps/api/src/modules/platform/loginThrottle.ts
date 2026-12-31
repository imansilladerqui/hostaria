import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { WindowCounter } from "../../kernel/windowCounter.js";

/**
 * Slows down password guessing. Only FAILED attempts count, under three keys:
 * - email and IP together: what one place may try against one account;
 * - the email alone, with more room: protects the account if the attacker changes IP, without
 *   letting a single place lock its owner out;
 * - the IP: stops someone trying a common password against many emails.
 * Over a limit, 429 until the window expires. A successful login clears that email and IP.
 */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILURES_PER_EMAIL_AND_IP = 5;
export const MAX_FAILURES_PER_EMAIL = 30;
export const MAX_FAILURES_PER_IP = 20;
@Injectable()
export class LoginThrottle {
  private readonly failures: WindowCounter;

  constructor(now: () => number = Date.now) {
    this.failures = new WindowCounter(LOGIN_WINDOW_MS, now);
  }

  /** Throws 429 if the email or the IP has used up its attempts. */
  assertAllowed(email: string, ip: string) {
    const blocked = [
      this.blockedFor(this.pair(email, ip), MAX_FAILURES_PER_EMAIL_AND_IP),
      this.blockedFor(`email:${email.toLowerCase()}`, MAX_FAILURES_PER_EMAIL),
      this.blockedFor(`ip:${ip}`, MAX_FAILURES_PER_IP),
    ].find((ms) => ms > 0);
    if (blocked) {
      const minutes = Math.ceil(blocked / 60_000);
      throw new HttpException(
        {
          code: "tooManyAttempts",
          message: `Too many failed attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordFailure(email: string, ip: string) {
    this.failures.increment(this.pair(email, ip));
    this.failures.increment(`email:${email.toLowerCase()}`);
    this.failures.increment(`ip:${ip}`);
  }

  recordSuccess(email: string, ip: string) {
    this.failures.reset(this.pair(email, ip));
  }

  private pair(email: string, ip: string) {
    return `pair:${email.toLowerCase()}|${ip}`;
  }

  /** Milliseconds this key stays blocked (0 = it may try). */
  private blockedFor(key: string, max: number) {
    return this.failures.count(key) >= max ? this.failures.remainingMs(key) : 0;
  }
}
