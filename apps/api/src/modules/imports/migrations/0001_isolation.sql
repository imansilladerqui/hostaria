-- A hotel's imports are seen only while that hotel is the one asked for.
DO $$
BEGIN
  CREATE ROLE hostaria_imports NOLOGIN;
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
END $$;--> statement-breakpoint
GRANT hostaria_imports TO CURRENT_USER;--> statement-breakpoint
GRANT USAGE ON SCHEMA "imports" TO hostaria_imports;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "imports"."records" TO hostaria_imports;--> statement-breakpoint
ALTER TABLE "imports"."records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "hotel" ON "imports"."records"
  USING (
    (SELECT current_setting('imports.all', true)) = 'on'
    OR "hotel_id" = (SELECT nullif(current_setting('imports.hotel_id', true), ''))::uuid
  );
