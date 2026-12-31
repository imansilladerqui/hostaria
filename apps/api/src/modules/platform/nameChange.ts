import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ActivityService } from "../activity/index.js";
import { AccountsService } from "./accounts.service.js";

const CHANGE_NAME = "change_name";

/** Changing your name, from any of the three doors. The change and its log entry go together. */
@Injectable()
export class NameChange implements OnModuleInit {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly accounts: AccountsService,
    private readonly activity: ActivityService,
  ) {}

  onModuleInit() {
    this.activity.onConfirm(CHANGE_NAME, (tx, actor, payload) =>
      this.apply(tx, actor, String(payload.name)),
    );
  }

  private async apply(executor: Executor, actor: Actor, name: string) {
    await this.accounts.rename(executor, actor.user.id, name);
    await this.activity.record(executor, {
      userId: actor.user.id,
      actorName: name,
      channel: actor.channel,
      clientName: actor.clientName,
      action: CHANGE_NAME,
      detail: { from: actor.user.name, to: name },
    });
  }

  /** From the screen or the terminal: the person has already confirmed. */
  async now(actor: Actor, name: string) {
    await this.db.transaction((tx) => this.apply(tx, actor, name));
  }

  /** From an AI: nothing changes yet. */
  propose(actor: Actor, name: string) {
    return this.activity.propose({
      userId: actor.user.id,
      clientName: actor.clientName ?? "Application",
      kind: CHANGE_NAME,
      payload: { name },
    });
  }
}
