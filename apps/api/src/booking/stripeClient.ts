import { z } from "zod";
import {
  type CheckoutRequest,
  type CheckoutState,
  MissingPaymentClient,
  type PaymentClient,
} from "./paymentClient.js";

const idSchema = z.object({ id: z.string() });
const linkSchema = z.object({ url: z.url() });
const sessionSchema = z.object({
  status: z.enum(["open", "complete", "expired"]),
  payment_status: z.enum(["paid", "unpaid", "no_payment_required"]),
});

/**
 * Stripe Connect (https://docs.stripe.com/connect), por su API y sin SDK.
 * - Sin comisión: cobro directo en la cuenta del hotel (él paga solo la tarjeta).
 * - Con comisión: cobro de la plataforma que se transfiere al hotel; hostar.ia paga la tarjeta
 *   de su comisión, así el hotel ve un único porcentaje.
 */
export class StripeClient implements PaymentClient {
  constructor(
    private readonly secretKey: string,
    private readonly request: typeof fetch = fetch,
    private readonly baseUrl = "https://api.stripe.com/v1",
  ) {}

  private async call(
    method: "GET" | "POST",
    path: string,
    options: { form?: Record<string, string>; account?: string | null; once?: string } = {},
  ): Promise<unknown> {
    const response = await this.request(`${this.baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.secretKey}`,
        ...(options.form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
        ...(options.account ? { "stripe-account": options.account } : {}),
        ...(options.once ? { "idempotency-key": options.once } : {}),
      },
      body: options.form ? new URLSearchParams(options.form).toString() : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    if (!response.ok) {
      throw new Error(`Stripe respondió ${response.status}: ${data?.error?.message ?? ""}`);
    }
    return data;
  }

  async createAccount({ name, email }: { name: string; email: string }) {
    const account = await this.call("POST", "/accounts", {
      form: { type: "standard", email, "business_profile[name]": name },
    });
    return idSchema.parse(account).id;
  }

  async onboardingUrl(accountId: string, returnUrl: string) {
    const link = await this.call("POST", "/account_links", {
      form: {
        account: accountId,
        type: "account_onboarding",
        return_url: returnUrl,
        refresh_url: returnUrl,
      },
    });
    return linkSchema.parse(link).url;
  }

  async canCharge(accountId: string) {
    const account = await this.call("GET", `/accounts/${encodeURIComponent(accountId)}`);
    return z.object({ charges_enabled: z.boolean() }).parse(account).charges_enabled;
  }

  async createCheckout(input: CheckoutRequest) {
    const platform = input.feeCents > 0;
    const form: Record<string, string> = {
      mode: "payment",
      client_reference_id: input.reference,
      customer_email: input.email,
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      expires_at: String(Math.floor(input.expiresAt.getTime() / 1000)),
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": input.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": String(input.amountCents),
      "line_items[0][price_data][product_data][name]": input.description,
      ...(platform
        ? {
            "payment_intent_data[on_behalf_of]": input.accountId,
            "payment_intent_data[transfer_data][destination]": input.accountId,
            "payment_intent_data[application_fee_amount]": String(input.feeCents),
          }
        : {}),
    };
    const session = await this.call("POST", "/checkout/sessions", {
      form,
      account: platform ? null : input.accountId,
      once: input.reference,
    });
    return idSchema.extend(linkSchema.shape).parse(session);
  }

  async checkoutState(sessionId: string, accountId: string | null): Promise<CheckoutState> {
    const session = sessionSchema.parse(
      await this.call("GET", `/checkout/sessions/${encodeURIComponent(sessionId)}`, {
        account: accountId,
      }),
    );
    if (session.payment_status === "paid") return "paid";
    return session.status === "expired" ? "expired" : "open";
  }
}

export const paymentClientFrom = (env: {
  STRIPE_SECRET_KEY?: string | undefined;
}): PaymentClient =>
  env.STRIPE_SECRET_KEY ? new StripeClient(env.STRIPE_SECRET_KEY) : new MissingPaymentClient();
