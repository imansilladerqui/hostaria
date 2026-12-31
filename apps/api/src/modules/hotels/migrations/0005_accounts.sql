CREATE TABLE "hotels"."charges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hotel_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"description" text NOT NULL,
	"amount" numeric(10, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hotels"."payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hotel_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"method" text NOT NULL,
	"amount" numeric(10, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hotels"."bookings" ADD CONSTRAINT "bookings_hotelId_id_unique" UNIQUE("hotel_id","id");
--> statement-breakpoint
ALTER TABLE "hotels"."charges" ADD CONSTRAINT "charges_hotel_id_hotels_id_fk" FOREIGN KEY ("hotel_id") REFERENCES "hotels"."hotels"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "hotels"."charges" ADD CONSTRAINT "charges_hotel_id_booking_id_bookings_hotel_id_id_fk" FOREIGN KEY ("hotel_id","booking_id") REFERENCES "hotels"."bookings"("hotel_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "hotels"."payments" ADD CONSTRAINT "payments_hotel_id_hotels_id_fk" FOREIGN KEY ("hotel_id") REFERENCES "hotels"."hotels"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "hotels"."payments" ADD CONSTRAINT "payments_hotel_id_booking_id_bookings_hotel_id_id_fk" FOREIGN KEY ("hotel_id","booking_id") REFERENCES "hotels"."bookings"("hotel_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "charges_booking_id_index" ON "hotels"."charges" USING btree ("booking_id");
--> statement-breakpoint
CREATE INDEX "payments_booking_id_index" ON "hotels"."payments" USING btree ("booking_id");
--> statement-breakpoint
ALTER TABLE "hotels"."charges" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "one_hotel" ON "hotels"."charges"
  USING (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  )
  WITH CHECK (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  );
--> statement-breakpoint
ALTER TABLE "hotels"."charges" ADD CONSTRAINT "charges_amount" CHECK ("amount" > 0);
--> statement-breakpoint
ALTER TABLE "hotels"."payments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "one_hotel" ON "hotels"."payments"
  USING (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  )
  WITH CHECK (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  );
--> statement-breakpoint
ALTER TABLE "hotels"."payments" ADD CONSTRAINT "payments_amount" CHECK ("amount" > 0);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "hotels"."charges", "hotels"."payments" TO hostaria_hotels;
