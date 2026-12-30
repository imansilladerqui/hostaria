ALTER TYPE "public"."channel_ota" ADD VALUE 'other';--> statement-breakpoint
ALTER TABLE "hotels" ADD COLUMN "channel_rooms" jsonb DEFAULT '{}'::jsonb NOT NULL;