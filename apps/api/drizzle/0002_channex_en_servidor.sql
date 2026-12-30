-- El índice de la propiedad por hotel deja de existir: ahora vive en hotels.channex_property_id.
DROP INDEX IF EXISTS "hotel_secrets_channex_property_unique";--> statement-breakpoint
DELETE FROM "hotel_secrets" WHERE "kind" = 'channex';--> statement-breakpoint
ALTER TABLE "hotel_secrets" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."secret_kind";--> statement-breakpoint
CREATE TYPE "public"."secret_kind" AS ENUM('ses_hospedajes');--> statement-breakpoint
ALTER TABLE "hotel_secrets" ALTER COLUMN "kind" SET DATA TYPE "public"."secret_kind" USING "kind"::"public"."secret_kind";--> statement-breakpoint
ALTER TABLE "hotels" ADD COLUMN "channex_property_id" text;--> statement-breakpoint
ALTER TABLE "hotels" ADD CONSTRAINT "hotels_channexPropertyId_unique" UNIQUE("channex_property_id");