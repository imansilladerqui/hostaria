CREATE SCHEMA "checkin";
--> statement-breakpoint
CREATE TABLE "checkin"."links" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"hotel_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "checkin"."registrations" (
	"booking_id" uuid PRIMARY KEY NOT NULL,
	"hotel_id" uuid NOT NULL,
	"arrival_time" text,
	"invited_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	"submitted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "checkin"."settings" (
	"hotel_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"room_choice" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "checkin"."travellers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hotel_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"second_last_name" text,
	"sex" text NOT NULL,
	"birth_date" date NOT NULL,
	"nationality" text NOT NULL,
	"document_type" text,
	"document_number" text,
	"document_support" text,
	"address" text NOT NULL,
	"city" text NOT NULL,
	"postcode" text NOT NULL,
	"country" text NOT NULL,
	"phone" text,
	"email" text,
	"kinship" text,
	CONSTRAINT "travellers_bookingId_position_unique" UNIQUE("booking_id","position")
);
--> statement-breakpoint
CREATE INDEX "links_booking_id_index" ON "checkin"."links" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "registrations_hotel_id_index" ON "checkin"."registrations" USING btree ("hotel_id");--> statement-breakpoint
CREATE INDEX "travellers_hotel_id_index" ON "checkin"."travellers" USING btree ("hotel_id");