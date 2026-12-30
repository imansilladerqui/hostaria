import { HttpStatus } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import {
  LOGIN_WINDOW_MS,
  LoginThrottle,
  MAX_FAILURES_PER_EMAIL,
  MAX_FAILURES_PER_IP,
} from "./loginThrottle.js";

const status = (fn: () => void) => {
  try {
    fn();
    return null;
  } catch (error) {
    return (error as { getStatus: () => number }).getStatus();
  }
};

describe("LoginThrottle", () => {
  it("bloquea un email tras 5 fallos y lo libera cuando caduca la ventana", () => {
    let now = 0;
    const throttle = new LoginThrottle(() => now);
    for (let i = 0; i < MAX_FAILURES_PER_EMAIL; i++) throttle.recordFailure("A@x.test", "1.1.1.1");
    expect(status(() => throttle.assertAllowed("a@x.test", "2.2.2.2"))).toBe(
      HttpStatus.TOO_MANY_REQUESTS,
    );
    now = LOGIN_WINDOW_MS;
    expect(status(() => throttle.assertAllowed("a@x.test", "2.2.2.2"))).toBeNull();
  });

  it("bloquea una IP que prueba contra muchos emails", () => {
    const throttle = new LoginThrottle(() => 0);
    for (let i = 0; i < MAX_FAILURES_PER_IP; i++) throttle.recordFailure(`u${i}@x.test`, "9.9.9.9");
    expect(status(() => throttle.assertAllowed("nuevo@x.test", "9.9.9.9"))).toBe(
      HttpStatus.TOO_MANY_REQUESTS,
    );
    expect(status(() => throttle.assertAllowed("nuevo@x.test", "8.8.8.8"))).toBeNull();
  });

  it("un login correcto limpia los fallos de ese email", () => {
    const throttle = new LoginThrottle(() => 0);
    for (let i = 0; i < MAX_FAILURES_PER_EMAIL - 1; i++)
      throttle.recordFailure("a@x.test", "1.1.1.1");
    throttle.recordSuccess("a@x.test");
    throttle.recordFailure("a@x.test", "1.1.1.1");
    expect(status(() => throttle.assertAllowed("a@x.test", "1.1.1.1"))).toBeNull();
  });
});
