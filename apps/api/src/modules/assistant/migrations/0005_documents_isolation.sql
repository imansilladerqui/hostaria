-- A hotel's documents are seen only while that hotel is the one asked for.
GRANT SELECT, INSERT, UPDATE, DELETE ON "assistant"."documents", "assistant"."chunks" TO hostaria_assistant;--> statement-breakpoint
ALTER TABLE "assistant"."documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "hotel" ON "assistant"."documents"
  USING ("hotel_id" = (SELECT nullif(current_setting('assistant.hotel_id', true), ''))::uuid);
--> statement-breakpoint
ALTER TABLE "assistant"."chunks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "hotel" ON "assistant"."chunks"
  USING ("hotel_id" = (SELECT nullif(current_setting('assistant.hotel_id', true), ''))::uuid);
