import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ENV } from "../../kernel/db/tokens.js";
import { createMailClient, MailClient } from "../../kernel/mail/mailClient.js";
import { ActivityModule } from "../activity/index.js";
import { AccessGuard } from "./accessGuard.js";
import { AccountsService } from "./accounts.service.js";
import { AdminsService } from "./admins.service.js";
import { AvatarsService } from "./avatars.service.js";
import { CleanupService } from "./cleanup.service.js";
import { AccountController } from "./http/account.controller.js";
import { AdminController } from "./http/admin.controller.js";
import { AvatarController } from "./http/avatar.controller.js";
import { InteractionController } from "./http/interaction.controller.js";
import { McpController } from "./http/mcp.controller.js";
import { PasswordController } from "./http/password.controller.js";
import { SecondFactorController } from "./http/secondFactor.controller.js";
import { LoginThrottle } from "./loginThrottle.js";
import { PlatformMcpTools } from "./mcpTools.js";
import { NameChange } from "./nameChange.js";
import { OAuthService } from "./oauth.service.js";
import { PasswordsService } from "./passwords.service.js";
import { FactorsService } from "./secondFactor/factors.service.js";

@Module({
  imports: [ActivityModule],
  controllers: [
    AvatarController,
    AdminController,
    AccountController,
    InteractionController,
    McpController,
    SecondFactorController,
    PasswordController,
  ],
  providers: [
    {
      provide: MailClient,
      inject: [ENV],
      useFactory: createMailClient,
    },
    AccountsService,
    OAuthService,
    NameChange,
    AdminsService,
    PasswordsService,
    CleanupService,
    AvatarsService,
    FactorsService,
    PlatformMcpTools,
    { provide: LoginThrottle, useFactory: () => new LoginThrottle() },
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
  exports: [OAuthService],
})
export class PlatformModule {}
