-- The wall between hotels, kept by the database too: this module's queries run as a role that the
-- policies bind. See `scope.ts`.
DO $$
BEGIN
  CREATE ROLE hostaria_checkin NOLOGIN;
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
END $$;--> statement-breakpoint
GRANT hostaria_checkin TO CURRENT_USER;--> statement-breakpoint
GRANT USAGE ON SCHEMA "checkin" TO hostaria_checkin;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "checkin"."settings", "checkin"."links", "checkin"."registrations", "checkin"."travellers" TO hostaria_checkin;--> statement-breakpoint
ALTER TABLE "checkin"."settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "checkin"."links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "checkin"."registrations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "checkin"."travellers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "one_hotel" ON "checkin"."settings"
  USING (
    (SELECT current_setting('checkin.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('checkin.hotel_id', true), ''))::uuid
  );--> statement-breakpoint
CREATE POLICY "one_hotel" ON "checkin"."links"
  USING (
    (SELECT current_setting('checkin.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('checkin.hotel_id', true), ''))::uuid
  );--> statement-breakpoint
CREATE POLICY "one_hotel" ON "checkin"."registrations"
  USING (
    (SELECT current_setting('checkin.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('checkin.hotel_id', true), ''))::uuid
  );--> statement-breakpoint
CREATE POLICY "one_hotel" ON "checkin"."travellers"
  USING (
    (SELECT current_setting('checkin.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('checkin.hotel_id', true), ''))::uuid
  );
