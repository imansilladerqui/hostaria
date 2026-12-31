import { createHash, randomBytes } from "node:crypto";
import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { and, asc, eq, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../../../kernel/config/env.js";
import type { Database, Executor } from "../../../kernel/db/client.js";
import { DB, ENV } from "../../../kernel/db/tokens.js";
import type { Actor, User } from "../../../kernel/http/actor.js";
import { WindowCounter } from "../../../kernel/windowCounter.js";
import { ActivityService } from "../../activity/index.js";
import { AccountsService } from "../accounts.service.js";
import { type ChallengeData, challenges, type FactorKind, factors } from "../schema.js";

export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_FACTORS = 10;
/** Anyone can ask to sign in with a passkey, so how often is limited per address. */
const MAX_PASSKEY_STARTS = 60;

/**
 * Passkeys are made on the person's own device (see the registration). Saying so lets the browser
 * ask for the fingerprint at once, instead of first offering phones and security keys. `hybrid`
 * keeps a synced passkey usable from a phone.
 */
const localPasskey = (passkey: { externalId: string }) => ({
  id: passkey.externalId,
  transports: ["internal" as const, "hybrid" as const],
});

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const expired = () =>
  new HttpException(
    { code: "challengeExpired", message: "That step has expired. Start again." },
    HttpStatus.UNAUTHORIZED,
  );
const rejected = () =>
  new HttpException(
    { code: "factorRejected", message: "It could not be verified" },
    HttpStatus.UNAUTHORIZED,
  );
const conflict = (code: string, message: string) =>
  new HttpException({ code, message }, HttpStatus.CONFLICT);

export type Challenge = typeof challenges.$inferSelect;
type NewFactor = Pick<
  typeof factors.$inferInsert,
  "kind" | "label" | "externalId" | "publicKey" | "counter"
>;

/**
 * Asks the browser to go straight to this computer's fingerprint or PIN. Only a preference: if the
 * passkey is not here, the browser still offers a phone or a security key.
 */
const onThisDevice = <T extends object>(options: T) => ({
  ...options,
  hints: ["client-device" as const],
});

@Injectable()
export class FactorsService {
  private readonly starts = new WindowCounter(15 * 60 * 1000);

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly accounts: AccountsService,
    private readonly activity: ActivityService,
  ) {}

  list(userId: string) {
    return this.db
      .select({
        id: factors.id,
        kind: factors.kind,
        label: factors.label,
        createdAt: factors.createdAt,
      })
      .from(factors)
      .where(eq(factors.userId, userId))
      .orderBy(asc(factors.createdAt));
  }

  async kindsOf(userId: string): Promise<FactorKind[]> {
    return [...new Set((await this.list(userId)).map((factor) => factor.kind))];
  }

  /** Returns the token that the browser keeps in a cookie while the step lasts. */
  async open(input: {
    userId?: string;
    purpose: Challenge["purpose"];
    sessionId?: string;
    data?: ChallengeData;
  }) {
    // Expired invitations stay: they are how a person who never joined is told apart.
    await this.db
      .delete(challenges)
      .where(and(lt(challenges.expiresAt, new Date()), ne(challenges.purpose, "invite")));
    const token = randomBytes(32).toString("base64url");
    await this.db.insert(challenges).values({
      ...input,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
    });
    return token;
  }

  async find(token: string | undefined) {
    const [challenge] = token
      ? await this.db
          .select()
          .from(challenges)
          .where(eq(challenges.tokenHash, hashToken(token)))
      : [];
    if (!challenge || challenge.expiresAt < new Date()) throw expired();
    return challenge;
  }

  private async save(challenge: Challenge, data: ChallengeData) {
    await this.db
      .update(challenges)
      .set({ data: { ...challenge.data, ...data } })
      .where(eq(challenges.id, challenge.id));
  }

  /** Counted before checking, so parallel requests cannot get extra tries. */
  private async spendAttempt(challenge: Challenge) {
    const [row] = await this.db
      .update(challenges)
      .set({ attempts: sql`${challenges.attempts} + 1` })
      .where(eq(challenges.id, challenge.id))
      .returning({ attempts: challenges.attempts });
    if (!row || row.attempts > MAX_ATTEMPTS) throw expired();
  }

  /** A challenge is used once: of two identical requests only one gets through. */
  private async close(executor: Executor, challenge: Challenge) {
    const closed = await executor
      .delete(challenges)
      .where(eq(challenges.id, challenge.id))
      .returning({ id: challenges.id });
    if (closed.length === 0) throw expired();
  }

  /** The user a step belongs to. Only a passkey sign-in has none yet. */
  owner(challenge: Challenge) {
    if (!challenge.userId) throw expired();
    return challenge.userId;
  }

  /** Signing in with the passkey alone: nobody is named, the device offers its own accounts. */
  async passwordlessStart(ip: string) {
    if (this.starts.increment(ip) > MAX_PASSKEY_STARTS) {
      throw new HttpException(
        { code: "tooManyAttempts", message: "Too many attempts. Try again in a few minutes." },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const options = onThisDevice(
      await generateAuthenticationOptions({
        rpID: this.relyingParty(),
        userVerification: "required",
      }),
    );
    const token = await this.open({
      purpose: "passwordless",
      data: { webauthn: options.challenge },
    });
    return { token, options };
  }

  /**
   * The passkey is the device and the fingerprint or PIN at once, so it needs no password.
   * Returns who it is.
   */
  async passwordlessSignIn(challenge: Challenge, response: AuthenticationResponseJSON) {
    const expected = challenge.data.webauthn;
    if (challenge.purpose !== "passwordless" || !expected) throw expired();
    // Used up before checking: one try per challenge.
    await this.close(this.db, challenge);
    const userId = Buffer.from(response.response.userHandle ?? "", "base64url").toString();
    if (!z.uuid().safeParse(userId).success) throw rejected();
    await this.verifyPasskey(userId, expected, response);
    return userId;
  }

  /** The options to confirm a change with a passkey, tied to the session that asks. */
  async confirmationStart(actor: Actor) {
    const passkeys = await this.passkeysOf(actor.user.id);
    const options = onThisDevice(
      await generateAuthenticationOptions({
        rpID: this.relyingParty(),
        userVerification: "required",
        allowCredentials: passkeys.map(localPasskey),
      }),
    );
    const token = await this.open({
      userId: actor.user.id,
      purpose: "confirm",
      sessionId: actor.sessionId,
      data: { webauthn: options.challenge },
    });
    return { token, options };
  }

  /**
   * Proof that it is still the person, before changing something important. With a passkey it is
   * the passkey, and the password is not accepted; without one, the password.
   */
  async confirm(
    actor: Actor,
    proof: { password?: string; assertion?: AuthenticationResponseJSON },
    token: string | undefined,
    ip: string,
  ) {
    if ((await this.passkeysOf(actor.user.id)).length === 0) {
      return this.accounts.confirmIdentity(actor, proof.password, ip);
    }
    if (!proof.assertion) {
      throw new HttpException(
        { code: "passkeyNeeded", message: "Confirm with your passkey to continue" },
        HttpStatus.FORBIDDEN,
      );
    }
    const challenge = await this.find(token);
    const own = challenge.purpose === "confirm" && challenge.sessionId === actor.sessionId;
    const expected = challenge.data.webauthn;
    if (!own || challenge.userId !== actor.user.id || !expected) throw expired();
    // Used up before checking: one try per challenge.
    await this.close(this.db, challenge);
    await this.verifyPasskey(actor.user.id, expected, proof.assertion);
  }

  private async verifyPasskey(
    userId: string,
    expected: string,
    response: AuthenticationResponseJSON,
    challengeToClose?: Challenge,
  ) {
    const passkey = (await this.passkeysOf(userId)).find((row) => row.externalId === response.id);
    if (!passkey?.publicKey) throw rejected();
    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: expected,
      expectedOrigin: this.env.PUBLIC_URL,
      expectedRPID: this.relyingParty(),
      credential: {
        id: passkey.externalId,
        publicKey: Buffer.from(passkey.publicKey, "base64url"),
        counter: passkey.counter,
      },
    }).catch(() => undefined);
    if (!result?.verified) throw rejected();
    if (challengeToClose) await this.close(this.db, challengeToClose);
    await this.db
      .update(factors)
      .set({ counter: result.authenticationInfo.newCounter })
      .where(eq(factors.id, passkey.id));
  }

  private passkeysOf(userId: string) {
    return this.db
      .select()
      .from(factors)
      .where(and(eq(factors.userId, userId), eq(factors.kind, "passkey")));
  }

  private relyingParty() {
    return new URL(this.env.PUBLIC_URL).hostname;
  }

  async passkeySignInOptions(challenge: Challenge) {
    const passkeys = await this.passkeysOf(this.owner(challenge));
    const options = onThisDevice(
      await generateAuthenticationOptions({
        rpID: this.relyingParty(),
        userVerification: "required",
        allowCredentials: passkeys.map(localPasskey),
      }),
    );
    await this.save(challenge, { webauthn: options.challenge });
    return options;
  }

  async passkeySignIn(challenge: Challenge, response: AuthenticationResponseJSON) {
    await this.spendAttempt(challenge);
    const expected = challenge.data.webauthn;
    if (!expected) throw rejected();
    await this.verifyPasskey(this.owner(challenge), expected, response, challenge);
  }

  async passkeyEnrolOptions(user: User, challenge: Challenge) {
    const passkeys = await this.passkeysOf(user.id);
    const options = await generateRegistrationOptions({
      rpName: "hostar.ia",
      // The same preference when the passkey is created.
      preferredAuthenticatorType: "localDevice",
      rpID: this.relyingParty(),
      userID: new TextEncoder().encode(user.id),
      userName: user.email,
      userDisplayName: user.name,
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      excludeCredentials: passkeys.map((passkey) => ({ id: passkey.externalId })),
    });
    await this.save(challenge, { webauthn: options.challenge });
    return options;
  }

  async passkeyEnrol(
    actor: Actor,
    challenge: Challenge,
    response: RegistrationResponseJSON,
    label: string,
  ) {
    await this.spendAttempt(challenge);
    const expected = challenge.data.webauthn;
    if (!expected) throw rejected();
    const result = await verifyRegistrationResponse({
      response,
      expectedChallenge: expected,
      expectedOrigin: this.env.PUBLIC_URL,
      expectedRPID: this.relyingParty(),
    }).catch(() => undefined);
    if (!result?.verified) throw rejected();
    const { credential } = result.registrationInfo;
    await this.add(actor, challenge, {
      kind: "passkey",
      label,
      externalId: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter,
    });
  }

  /** Enrolment belongs to the session that confirmed the password, and to no other. */
  assertEnrolment(challenge: Challenge, actor: Actor) {
    const own = challenge.purpose === "enrol" && challenge.sessionId === actor.sessionId;
    if (!own || challenge.userId !== actor.user.id) throw expired();
  }

  private async add(actor: Actor, challenge: Challenge, factor: NewFactor) {
    this.assertEnrolment(challenge, actor);
    const existing = await this.list(actor.user.id);
    if (existing.length >= MAX_FACTORS) {
      throw conflict("tooManyFactors", "Remove one before adding another");
    }
    await this.db.transaction(async (tx) => {
      await this.close(tx, challenge);
      const added = await tx
        .insert(factors)
        .values({ ...factor, userId: actor.user.id })
        .onConflictDoNothing()
        .returning({ id: factors.id });
      if (added.length === 0) throw conflict("alreadyAdded", "That one is already added");
      if (existing.length === 0 && actor.sessionId) {
        await this.accounts.endOtherSessions(tx, actor.user.id, actor.sessionId);
      }
      await this.log(tx, actor, "secondFactor.added", factor.kind);
    });
  }

  /** Turning the second factor off: the account goes back to password only. */
  async removeAll(actor: Actor) {
    await this.db.transaction(async (tx) => {
      const removed = await tx
        .delete(factors)
        .where(eq(factors.userId, actor.user.id))
        .returning({ kind: factors.kind });
      if (removed[0]) await this.log(tx, actor, "secondFactor.removed", removed[0].kind);
    });
  }

  async remove(actor: Actor, id: string) {
    return this.db.transaction(async (tx) => {
      const [removed] = await tx
        .delete(factors)
        .where(and(eq(factors.id, id), eq(factors.userId, actor.user.id)))
        .returning({ kind: factors.kind });
      if (removed) await this.log(tx, actor, "secondFactor.removed", removed.kind);
      return !!removed;
    });
  }

  private log(executor: Executor, actor: Actor, action: string, factor: FactorKind) {
    return this.activity.record(executor, {
      userId: actor.user.id,
      actorName: actor.user.name,
      channel: actor.channel,
      action,
      detail: { factor },
    });
  }
}
