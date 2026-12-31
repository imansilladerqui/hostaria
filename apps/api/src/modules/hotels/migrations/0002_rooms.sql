CREATE TABLE "hotels"."categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hotel_id" uuid NOT NULL,
	"name" text NOT NULL,
	"capacity" integer NOT NULL,
	"price" numeric(10, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_hotelId_name_unique" UNIQUE("hotel_id","name"),
	CONSTRAINT "categories_hotelId_id_unique" UNIQUE("hotel_id","id")
);
--> statement-breakpoint
CREATE TABLE "hotels"."rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hotel_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"number" text NOT NULL,
	"price" numeric(10, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rooms_hotelId_number_unique" UNIQUE("hotel_id","number")
);
--> statement-breakpoint
ALTER TABLE "hotels"."categories" ADD CONSTRAINT "categories_hotel_id_hotels_id_fk" FOREIGN KEY ("hotel_id") REFERENCES "hotels"."hotels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotels"."rooms" ADD CONSTRAINT "rooms_hotel_id_hotels_id_fk" FOREIGN KEY ("hotel_id") REFERENCES "hotels"."hotels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotels"."rooms" ADD CONSTRAINT "rooms_hotel_id_category_id_categories_hotel_id_id_fk" FOREIGN KEY ("hotel_id","category_id") REFERENCES "hotels"."categories"("hotel_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rooms_category_id_index" ON "hotels"."rooms" USING btree ("category_id");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "hotels"."categories", "hotels"."rooms" TO hostaria_hotels;--> statement-breakpoint
ALTER TABLE "hotels"."categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "one_hotel" ON "hotels"."categories"
  USING (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  )
  WITH CHECK (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  );
--> statement-breakpoint
ALTER TABLE "hotels"."rooms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "one_hotel" ON "hotels"."rooms"
  USING (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  )
  WITH CHECK (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  );
