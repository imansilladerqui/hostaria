import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { AiModule } from "./ai/ai.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { BookingModule } from "./booking/booking.module.js";
import { ChannelModule } from "./channels/channel.module.js";
import { ChannelOutboxModule } from "./channels/channelOutbox.js";
import { CheckinModule } from "./checkin/checkin.module.js";
import { DatabaseErrorFilter } from "./common/databaseError.filter.js";
import { ConfigModule } from "./config/config.module.js";
import { DbModule } from "./db/db.module.js";
import { GuestsModule } from "./guests/guests.module.js";
import { HealthController } from "./health/health.controller.js";
import { HotelsModule } from "./hotels/hotels.module.js";
import { InventoryModule } from "./inventory/inventory.module.js";
import { InvoicesModule } from "./invoices/invoices.module.js";
import { MailModule } from "./mail/mailClient.js";
import { OnboardingModule } from "./onboarding/onboarding.module.js";
import { OpenApiController } from "./openapi/openapi.controller.js";
import { PlatformModule } from "./platform/platform.module.js";
import { PlatformSettingsModule } from "./platform/platformSettings.service.js";
import { RatesModule } from "./rates/rates.module.js";
import { ReservationsModule } from "./reservations/reservations.module.js";
import { TeamModule } from "./team/team.module.js";
import { TranslationsModule } from "./translations/translations.module.js";

/** Un módulo por área del negocio. Cada fase añade los suyos: rooms, rates, reservations... */
@Module({
  imports: [
    ConfigModule,
    DbModule,
    MailModule,
    PlatformSettingsModule,
    ChannelOutboxModule,
    AuthModule,
    HotelsModule,
    InventoryModule,
    RatesModule,
    ReservationsModule,
    GuestsModule,
    CheckinModule,
    BookingModule,
    InvoicesModule,
    ChannelModule,
    AiModule,
    OnboardingModule,
    TeamModule,
    TranslationsModule,
    PlatformModule,
  ],
  controllers: [HealthController, OpenApiController],
  providers: [{ provide: APP_FILTER, useClass: DatabaseErrorFilter }],
})
export class AppModule {}
