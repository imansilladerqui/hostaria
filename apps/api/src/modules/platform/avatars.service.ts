import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import type { Database } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";
import type { Actor } from "../../kernel/http/actor.js";
import { WindowCounter } from "../../kernel/windowCounter.js";
import { ActivityService } from "../activity/index.js";
import { avatars } from "./schema.js";

const MAX_BYTES = 20_000;
/** Twice the biggest circle it is shown in, for sharp screens. */
const SIZE = 128;
/** Refused before decoding: a tiny file can declare an enormous picture. */
const MAX_PIXELS = SIZE * SIZE;
const MAX_UPLOADS_PER_HOUR = 5;

const badImage = () =>
  new HttpException(
    { code: "badImage", message: "That photo could not be used. Try another one." },
    HttpStatus.UNPROCESSABLE_ENTITY,
  );

/**
 * Decodes the upload and writes a new JPEG from its pixels: what is kept is always a picture, a
 * small square, and carries none of the original metadata (such as where it was taken).
 */
const cleanPhoto = async (bytes: Buffer) => {
  if (bytes.length > MAX_BYTES) throw badImage();
  try {
    const picture = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "warning" });
    if ((await picture.metadata()).format !== "jpeg") throw badImage();
    return await picture.rotate().resize(SIZE, SIZE).jpeg({ quality: 80 }).toBuffer();
  } catch {
    throw badImage();
  }
};

@Injectable()
export class AvatarsService {
  private readonly uploads = new WindowCounter(60 * 60 * 1000);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly activity: ActivityService,
  ) {}

  /** Where the browser finds the photo. It changes with the photo, so it can be cached. */
  async urlOf(userId: string) {
    const [avatar] = await this.db
      .select({ updatedAt: avatars.updatedAt })
      .from(avatars)
      .where(eq(avatars.userId, userId));
    return avatar && `/api/me/avatar?v=${avatar.updatedAt.getTime()}`;
  }

  async imageOf(userId: string) {
    const [avatar] = await this.db.select().from(avatars).where(eq(avatars.userId, userId));
    return avatar && Buffer.from(avatar.image, "base64");
  }

  async save(actor: Actor, image: string) {
    if (this.uploads.increment(actor.user.id) > MAX_UPLOADS_PER_HOUR) {
      throw new HttpException(
        { code: "tooManyAttempts", message: "Too many photos in a row. Try again later." },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const bytes = await cleanPhoto(Buffer.from(image, "base64"));
    const values = { image: bytes.toString("base64"), updatedAt: new Date() };
    await this.db.transaction(async (tx) => {
      await tx
        .insert(avatars)
        .values({ userId: actor.user.id, ...values })
        .onConflictDoUpdate({ target: avatars.userId, set: values });
      await this.log(tx, actor, "avatar.changed");
    });
  }

  async remove(actor: Actor) {
    await this.db.transaction(async (tx) => {
      const removed = await tx.delete(avatars).where(eq(avatars.userId, actor.user.id)).returning();
      if (removed.length > 0) await this.log(tx, actor, "avatar.removed");
    });
  }

  private log(executor: Parameters<ActivityService["record"]>[0], actor: Actor, action: string) {
    return this.activity.record(executor, {
      userId: actor.user.id,
      actorName: actor.user.name,
      channel: actor.channel,
      action,
      detail: {},
    });
  }
}
