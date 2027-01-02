-- Traces cross hotels: no person's own session reads them, only the platform's own queries.
GRANT SELECT, INSERT, DELETE ON "assistant"."traces" TO hostaria_assistant;--> statement-breakpoint
ALTER TABLE "assistant"."traces" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "platform" ON "assistant"."traces"
  USING ((SELECT current_setting('assistant.all', true)) = 'on');
