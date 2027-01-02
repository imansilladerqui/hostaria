ALTER TABLE "assistant"."budgets" ALTER COLUMN "monthly_usd" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "assistant"."budgets" ADD COLUMN "enabled" boolean DEFAULT true NOT NULL;