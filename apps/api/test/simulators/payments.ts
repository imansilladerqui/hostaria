import type {
  CheckoutRequest,
  CheckoutState,
  PaymentClient,
} from "../../src/booking/paymentClient.js";

/** Solo para los tests: un Stripe en memoria. `pay` hace lo que haría el huésped. */
export class SimulatedPaymentClient implements PaymentClient {
  readonly checkouts: (CheckoutRequest & { id: string; state: CheckoutState })[] = [];
  down = false;

  async createAccount() {
    return "acct_prueba";
  }

  async onboardingUrl() {
    return "https://pagos.test/alta";
  }

  async canCharge() {
    return true;
  }

  async createCheckout(request: CheckoutRequest) {
    if (this.down) throw new Error("Stripe no responde");
    const id = `cs_${this.checkouts.length + 1}`;
    this.checkouts.push({ ...request, id, state: "open" });
    return { id, url: `https://pagos.test/${id}` };
  }

  async checkoutState(sessionId: string) {
    return this.checkouts.find((checkout) => checkout.id === sessionId)?.state ?? "expired";
  }

  settle(state: CheckoutState) {
    const last = this.checkouts.at(-1);
    if (last) last.state = state;
  }

  clear() {
    this.checkouts.length = 0;
    this.down = false;
  }
}
