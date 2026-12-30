ALTER TYPE "public"."reservation_source" ADD VALUE 'web';--> statement-breakpoint
ALTER TYPE "public"."reservation_source" ADD VALUE 'ai';--> statement-breakpoint
ALTER TABLE "hotels" ADD COLUMN "booking_slug" text;--> statement-breakpoint
ALTER TABLE "hotels" ADD COLUMN "booking_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "hotels" ADD COLUMN "city" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hotels" ADD COLUMN "stripe_account_id" text;--> statement-breakpoint
ALTER TABLE "hotels" ADD COLUMN "stripe_ready" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "payment_session_id" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "payment_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hotels" ADD CONSTRAINT "hotels_bookingSlug_unique" UNIQUE("booking_slug");