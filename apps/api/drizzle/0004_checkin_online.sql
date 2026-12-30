ALTER TABLE "reservations" ADD COLUMN "online_checkin_token" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "online_checkin" jsonb;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "online_checkin_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_onlineCheckinToken_unique" UNIQUE("online_checkin_token");