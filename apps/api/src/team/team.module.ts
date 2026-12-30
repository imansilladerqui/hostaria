import { Module } from "@nestjs/common";
import { OnboardingModule } from "../onboarding/onboarding.module.js";
import { TeamController } from "./team.controller.js";
import { TeamService } from "./team.service.js";

@Module({
  imports: [OnboardingModule],
  controllers: [TeamController],
  providers: [TeamService],
})
export class TeamModule {}
