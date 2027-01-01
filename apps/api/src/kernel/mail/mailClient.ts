import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { HttpException, HttpStatus, Logger } from "@nestjs/common";
import { WindowCounter } from "../windowCounter.js";

export type Mail = {
  to: string;
  subject: string;
  html: string;
  /** The plain version: spam filters distrust an HTML-only message. */
  text: string;
  /** Pictures that travel inside the message, shown where the HTML says `cid:<id>`. */
  images?: { id: string; filename: string; content: string }[];
};

const fail = (status: HttpStatus, code: string, message: string) =>
  new HttpException({ code, message }, status);

/** Enough for any real use: past this, somebody is filling another person's inbox. */
export const MAX_MAILS_PER_ADDRESS_PER_HOUR = 10;

/** The only thing the rest of the app knows about mail: another provider is another class. */
export abstract class MailClient {
  private readonly sent = new WindowCounter(60 * 60 * 1000);

  /** Every message goes through here, whatever asked for it, so the limit cannot be skipped. */
  async send(mail: Mail): Promise<Delivery> {
    if (this.sent.increment(mail.to.toLowerCase()) > MAX_MAILS_PER_ADDRESS_PER_HOUR) {
      throw fail(
        HttpStatus.TOO_MANY_REQUESTS,
        "tooManyMails",
        "Too many emails to that address. Try again in an hour.",
      );
    }
    return this.deliver(mail);
  }

  protected abstract deliver(mail: Mail): Promise<Delivery>;
}

/** `savedAs` is set when the message stayed on this machine instead of leaving. */
export type Delivery = { savedAs?: string };

/** Resend (resend.com): one call to its API per message. */
export class ResendMailClient extends MailClient {
  private readonly logger = new Logger(ResendMailClient.name);

  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly baseUrl = "https://api.resend.com",
  ) {
    super();
  }

  protected async deliver(mail: Mail): Promise<Delivery> {
    const response = await fetch(`${this.baseUrl}/emails`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: `hostar.ia <${this.from}>`,
        to: [mail.to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        attachments: mail.images?.map(({ id, filename, content }) => ({
          content,
          filename,
          content_id: id,
        })),
      }),
      signal: AbortSignal.timeout(10_000),
    }).catch((error: Error) => error);
    if (!(response instanceof Error) && response.ok) return {};
    // The provider's reason goes to the server log, not to the screen.
    const reason =
      response instanceof Error
        ? response.message
        : `${response.status} ${await response.text().catch(() => "")}`;
    this.logger.warn(`Mail not sent: ${reason}`);
    // 403 is Resend refusing the sender or the recipient: trying again will not help.
    const message =
      !(response instanceof Error) && response.status === 403
        ? "Resend refused it. Until you verify a domain there, it only delivers to your own address."
        : "The email could not be sent. Try again.";
    throw fail(HttpStatus.BAD_GATEWAY, "mailFailed", message);
  }
}

/**
 * For your own machine, before there is a mail service: each message becomes a file that opens in
 * the browser. It holds a one-time link, so only your user can read it.
 */
export class LocalMailClient extends MailClient {
  private readonly logger = new Logger(LocalMailClient.name);

  constructor(private readonly folder: string) {
    super();
  }

  protected async deliver(mail: Mail): Promise<Delivery> {
    const recipient = mail.to.replace(/[^a-z0-9@._-]/gi, "_");
    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${recipient}.html`;
    await mkdir(this.folder, { recursive: true, mode: 0o700 });
    // A file has no attachments: the pictures go in the page itself.
    let html = mail.html;
    for (const image of mail.images ?? []) {
      html = html.replaceAll(`cid:${image.id}`, `data:image/png;base64,${image.content}`);
    }
    await writeFile(join(this.folder, name), html, { mode: 0o600 });
    this.logger.log(`Mail kept on this machine: .mail/${name}`);
    return { savedAs: `.mail/${name}` };
  }
}

/** A public site with no mail service: sending fails and says why. */
export class MissingMailClient extends MailClient {
  protected async deliver(): Promise<Delivery> {
    throw fail(
      HttpStatus.SERVICE_UNAVAILABLE,
      "mailNotSetUp",
      "Email is not set up: add RESEND_API_KEY and MAIL_FROM and restart.",
    );
  }
}

const isThisMachine = (url: string) => {
  const { hostname } = new URL(url);
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname.endsWith(".localhost");
};

/**
 * Mail really leaves only with a key and a sender. Without both, your own machine keeps it in the
 * repository's `.mail/` folder.
 */
export const createMailClient = (env: {
  RESEND_API_KEY?: string | undefined;
  MAIL_FROM?: string | undefined;
  PUBLIC_URL: string;
}): MailClient => {
  if (env.RESEND_API_KEY && env.MAIL_FROM) {
    return new ResendMailClient(env.RESEND_API_KEY, env.MAIL_FROM);
  }
  if (!isThisMachine(env.PUBLIC_URL)) return new MissingMailClient();
  // From `src/kernel/mail` and from `dist/kernel/mail` alike, five levels up is the repository.
  return new LocalMailClient(fileURLToPath(new URL("../../../../../.mail", import.meta.url)));
};
