CREATE TABLE "assistant"."traces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"hotel_id" uuid NOT NULL,
	"user_id" uuid,
	"model" text,
	"outcome" text NOT NULL,
	"ms" integer NOT NULL,
	"steps" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "traces_created_at_index" ON "assistant"."traces" USING btree ("created_at");