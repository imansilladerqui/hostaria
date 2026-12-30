import { Module } from "@nestjs/common";
import { CancellationPoliciesService } from "./cancellationPolicies.service.js";
import { DailyRatesService } from "./dailyRates.service.js";
import { RatePlansService } from "./ratePlans.service.js";
import {
  CancellationPoliciesController,
  DailyRatesController,
  RatePlansController,
} from "./rates.controller.js";

/** Tarifas: a qué precio y con qué condiciones se vende cada tipo de habitación. */
@Module({
  controllers: [CancellationPoliciesController, RatePlansController, DailyRatesController],
  providers: [CancellationPoliciesService, RatePlansService, DailyRatesService],
  exports: [DailyRatesService, RatePlansService, CancellationPoliciesService],
})
export class RatesModule {}
