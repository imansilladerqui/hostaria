-- A person's notes are theirs alone.
GRANT SELECT, INSERT, DELETE ON "assistant"."memories" TO hostaria_assistant;--> statement-breakpoint
ALTER TABLE "assistant"."memories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "own" ON "assistant"."memories"
  USING ("user_id" = (SELECT nullif(current_setting('assistant.user_id', true), ''))::uuid);
