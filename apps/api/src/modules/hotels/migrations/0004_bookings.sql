CREATE TABLE "hotels"."bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hotel_id" uuid NOT NULL,
	"guest_id" uuid NOT NULL,
	"room_id" uuid NOT NULL,
	"check_in" date NOT NULL,
	"check_out" date NOT NULL,
	"price" numeric(10, 2),
	"status" text DEFAULT 'confirmed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hotels"."guests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hotel_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"phone" text,
	"country" text,
	"document" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guests_hotelId_id_unique" UNIQUE("hotel_id","id")
);
--> statement-breakpoint
ALTER TABLE "hotels"."rooms" ADD CONSTRAINT "rooms_hotelId_id_unique" UNIQUE("hotel_id","id");
--> statement-breakpoint
ALTER TABLE "hotels"."bookings" ADD CONSTRAINT "bookings_hotel_id_hotels_id_fk" FOREIGN KEY ("hotel_id") REFERENCES "hotels"."hotels"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "hotels"."bookings" ADD CONSTRAINT "bookings_hotel_id_guest_id_guests_hotel_id_id_fk" FOREIGN KEY ("hotel_id","guest_id") REFERENCES "hotels"."guests"("hotel_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "hotels"."bookings" ADD CONSTRAINT "bookings_hotel_id_room_id_rooms_hotel_id_id_fk" FOREIGN KEY ("hotel_id","room_id") REFERENCES "hotels"."rooms"("hotel_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "hotels"."guests" ADD CONSTRAINT "guests_hotel_id_hotels_id_fk" FOREIGN KEY ("hotel_id") REFERENCES "hotels"."hotels"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "bookings_hotel_id_check_in_index" ON "hotels"."bookings" USING btree ("hotel_id","check_in");
--> statement-breakpoint
CREATE INDEX "bookings_guest_id_index" ON "hotels"."bookings" USING btree ("guest_id");
--> statement-breakpoint
CREATE INDEX "guests_hotel_id_email_index" ON "hotels"."guests" USING btree ("hotel_id","email");
--> statement-breakpoint
ALTER TABLE "hotels"."guests" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "one_hotel" ON "hotels"."guests"
  USING (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  )
  WITH CHECK (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  );
--> statement-breakpoint
ALTER TABLE "hotels"."bookings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "one_hotel" ON "hotels"."bookings"
  USING (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  )
  WITH CHECK (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  );
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "hotels"."guests", "hotels"."bookings" TO hostaria_hotels;
--> statement-breakpoint
ALTER TABLE "hotels"."bookings" ADD CONSTRAINT "bookings_stay" CHECK ("check_out" > "check_in");
--> statement-breakpoint
-- A room holds one stay a night. The database refuses the second, even if two arrive at once.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE "hotels"."bookings" ADD CONSTRAINT "bookings_no_overlap" EXCLUDE USING gist (
  "room_id" WITH =, daterange("check_in", "check_out") WITH &&
) WHERE ("status" <> 'cancelled');
