-- The wall between hotels, kept by the database too. The owner of a table is not bound by its
-- policies, so the queries of this module run as a role that is: see `scope.ts`.
DO $$
BEGIN
  CREATE ROLE hostaria_hotels NOLOGIN;
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
END $$;--> statement-breakpoint
GRANT hostaria_hotels TO CURRENT_USER;--> statement-breakpoint
GRANT USAGE ON SCHEMA "hotels" TO hostaria_hotels;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "hotels"."hotels", "hotels"."members" TO hostaria_hotels;--> statement-breakpoint
ALTER TABLE "hotels"."hotels" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "hotels"."members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- A setting that is not there, or left empty by an earlier transaction, matches no row.
CREATE POLICY "one_hotel" ON "hotels"."hotels"
  USING (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  )
  WITH CHECK (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  );--> statement-breakpoint
CREATE POLICY "one_hotel" ON "hotels"."members"
  USING (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  )
  WITH CHECK (
    (SELECT current_setting('hotels.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('hotels.hotel_id', true), ''))::uuid
  );--> statement-breakpoint
-- Someone's own hotels, to list them. Reading only.
CREATE POLICY "own_memberships" ON "hotels"."members" FOR SELECT
  USING ("user_id" = (SELECT nullif(current_setting('hotels.user_id', true), ''))::uuid);--> statement-breakpoint
CREATE POLICY "own_hotels" ON "hotels"."hotels" FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM "hotels"."members" AS "mine"
      WHERE "mine"."hotel_id" = "hotels"."id"
        AND "mine"."user_id" = (SELECT nullif(current_setting('hotels.user_id', true), ''))::uuid
    )
  );
