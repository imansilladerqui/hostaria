export const PAYMENT_CLIENT = Symbol("PAYMENT_CLIENT");

export type CheckoutRequest = {
  accountId: string;
  /** Referencia nuestra: repetir la petición no crea un segundo cobro. */
  reference: string;
  amountCents: number;
  /** Lo que se queda hostar.ia (0 en la web del hotel). */
  feeCents: number;
  currency: string;
  description: string;
  email: string;
  successUrl: string;
  cancelUrl: string;
  expiresAt: Date;
};

export type CheckoutState = "open" | "paid" | "expired";

/** El cobro con tarjeta: el hotel tiene su cuenta y el dinero va a ella. */
export interface PaymentClient {
  createAccount(hotel: { name: string; email: string }): Promise<string>;
  /** La pantalla del proveedor donde el hotel completa sus datos. */
  onboardingUrl(accountId: string, returnUrl: string): Promise<string>;
  canCharge(accountId: string): Promise<boolean>;
  createCheckout(request: CheckoutRequest): Promise<{ id: string; url: string }>;
  /** `accountId` si el cobro vive en la cuenta del hotel (reservas sin comisión). */
  checkoutState(sessionId: string, accountId: string | null): Promise<CheckoutState>;
}

/** Sin clave de Stripe: cada intento falla con un motivo claro, sin fingir ningún cobro. */
export class MissingPaymentClient implements PaymentClient {
  private fail(): never {
    throw new Error("Falta la clave de Stripe (STRIPE_SECRET_KEY)");
  }
  async createAccount(): Promise<string> {
    return this.fail();
  }
  async onboardingUrl(): Promise<string> {
    return this.fail();
  }
  async canCharge(): Promise<boolean> {
    return this.fail();
  }
  async createCheckout(): Promise<{ id: string; url: string }> {
    return this.fail();
  }
  async checkoutState(): Promise<CheckoutState> {
    return this.fail();
  }
}
