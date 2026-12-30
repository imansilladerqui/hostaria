ALTER TABLE "reservations" ADD COLUMN "checkin_invited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "checkin_reminded_at" timestamp with time zone;