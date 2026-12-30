import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { InventoryModule } from "../inventory/inventory.module.js";
import { RatesModule } from "../rates/rates.module.js";
import { InvitationMailer } from "./invitationMail.js";
import { InvitationsService } from "./invitations.service.js";
import { OnboardingController, SignupController } from "./onboarding.controller.js";
import { OnboardingService } from "./onboarding.service.js";

@Module({
  imports: [AuthModule, InventoryModule, RatesModule],
  controllers: [SignupController, OnboardingController],
  providers: [InvitationsService, InvitationMailer, OnboardingService],
  exports: [InvitationsService, InvitationMailer],
})
export class OnboardingModule {}
