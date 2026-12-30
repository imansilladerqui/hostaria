DROP TABLE "hotel_secrets" CASCADE;--> statement-breakpoint
DROP TABLE "ses_reports" CASCADE;--> statement-breakpoint
ALTER TABLE "guests" DROP COLUMN "preferred_payment";--> statement-breakpoint
DROP TYPE "public"."payment_preference";--> statement-breakpoint
DROP TYPE "public"."secret_kind";--> statement-breakpoint
DROP TYPE "public"."ses_report_status";