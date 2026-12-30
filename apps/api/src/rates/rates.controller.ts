import {
  type BulkRatesInput,
  bulkRatesSchema,
  type CancellationPolicy,
  type CreateCancellationPolicyInput,
  type CreateRatePlanInput,
  createCancellationPolicySchema,
  createRatePlanSchema,
  type DailyRate,
  type RatePlan,
  type RatesQuery,
  ratesQuerySchema,
  type UpdateCancellationPolicyInput,
  type UpdateRatePlanInput,
  updateCancellationPolicySchema,
  updateRatePlanSchema,
} from "@hostaria/shared";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CurrentSession, Roles } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { CancellationPoliciesService } from "./cancellationPolicies.service.js";
import { DailyRatesService } from "./dailyRates.service.js";
import { RatePlansService } from "./ratePlans.service.js";

@Controller("cancellation-policies")
export class CancellationPoliciesController {
  constructor(private readonly policies: CancellationPoliciesService) {}

  @Get()
  list(@CurrentSession() session: SessionContext): Promise<CancellationPolicy[]> {
    return this.policies.list(session.hotel.id);
  }

  @Post()
  @Roles("owner")
  create(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(createCancellationPolicySchema))
    body: CreateCancellationPolicyInput,
  ): Promise<CancellationPolicy> {
    return this.policies.create(session.hotel.id, body);
  }

  @Patch(":id")
  @Roles("owner")
  update(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateCancellationPolicySchema))
    body: UpdateCancellationPolicyInput,
  ): Promise<CancellationPolicy> {
    return this.policies.update(session.hotel.id, id, body);
  }

  @Delete(":id")
  @Roles("owner")
  @HttpCode(204)
  remove(@CurrentSession() session: SessionContext, @Param("id", ParseUUIDPipe) id: string) {
    return this.policies.remove(session.hotel.id, id);
  }
}

@Controller("rate-plans")
export class RatePlansController {
  constructor(private readonly ratePlans: RatePlansService) {}

  @Get()
  list(@CurrentSession() session: SessionContext): Promise<RatePlan[]> {
    return this.ratePlans.list(session.hotel.id);
  }

  @Post()
  @Roles("owner")
  create(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(createRatePlanSchema)) body: CreateRatePlanInput,
  ): Promise<RatePlan> {
    return this.ratePlans.create(session.hotel.id, body);
  }

  @Patch(":id")
  @Roles("owner")
  update(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateRatePlanSchema)) body: UpdateRatePlanInput,
  ): Promise<RatePlan> {
    return this.ratePlans.update(session.hotel.id, id, body);
  }

  @Delete(":id")
  @Roles("owner")
  @HttpCode(204)
  remove(@CurrentSession() session: SessionContext, @Param("id", ParseUUIDPipe) id: string) {
    return this.ratePlans.remove(session.hotel.id, id);
  }
}

@Controller("rates")
export class DailyRatesController {
  constructor(private readonly rates: DailyRatesService) {}

  /** GET /api/rates?from=2027-07-01&to=2027-07-31 */
  @Get()
  list(
    @CurrentSession() session: SessionContext,
    @Query(new ZodValidationPipe(ratesQuerySchema)) query: RatesQuery,
  ): Promise<DailyRate[]> {
    return this.rates.list(session.hotel.id, query);
  }

  /** PUT porque es idempotente: repetir la misma petición deja el mismo resultado. */
  @Put()
  @Roles("owner")
  bulkSet(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(bulkRatesSchema)) body: BulkRatesInput,
  ): Promise<{ updated: number }> {
    return this.rates.bulkSet(session.hotel.id, body);
  }
}
