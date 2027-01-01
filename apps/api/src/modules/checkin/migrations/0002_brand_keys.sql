CREATE TABLE "checkin"."api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hotel_id" uuid NOT NULL,
	"name" text NOT NULL,
	"key_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "api_keys_keyHash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
ALTER TABLE "checkin"."settings" ADD COLUMN "color" text;--> statement-breakpoint
ALTER TABLE "checkin"."settings" ADD COLUMN "logo" text;--> statement-breakpoint
CREATE INDEX "api_keys_hotel_id_index" ON "checkin"."api_keys" USING btree ("hotel_id");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "checkin"."api_keys" TO hostaria_checkin;--> statement-breakpoint
ALTER TABLE "checkin"."api_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "one_hotel" ON "checkin"."api_keys"
  USING (
    (SELECT current_setting('checkin.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('checkin.hotel_id', true), ''))::uuid
  );
