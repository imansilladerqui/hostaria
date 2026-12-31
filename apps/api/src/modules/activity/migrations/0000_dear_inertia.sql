CREATE SCHEMA "activity";
--> statement-breakpoint
CREATE TABLE "activity"."entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"actor_name" text NOT NULL,
	"channel" text NOT NULL,
	"client_name" text,
	"action" text NOT NULL,
	"detail" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "activity"."proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"client_name" text NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "entries_user_id_created_at_index" ON "activity"."entries" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "proposals_user_id_status_index" ON "activity"."proposals" USING btree ("user_id","status");