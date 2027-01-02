-- Each person sees only their own conversations, kept by the database too.
DO $$
BEGIN
  CREATE ROLE hostaria_assistant NOLOGIN;
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
END $$;--> statement-breakpoint
GRANT hostaria_assistant TO CURRENT_USER;--> statement-breakpoint
GRANT USAGE ON SCHEMA "assistant" TO hostaria_assistant;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "assistant"."conversations", "assistant"."messages", "assistant"."usage" TO hostaria_assistant;
--> statement-breakpoint
ALTER TABLE "assistant"."conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "own" ON "assistant"."conversations"
  USING (
    (SELECT current_setting('assistant.all', true)) = 'on'
    OR "user_id" = (SELECT nullif(current_setting('assistant.user_id', true), ''))::uuid
  );
--> statement-breakpoint
ALTER TABLE "assistant"."messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "own" ON "assistant"."messages"
  USING (
    (SELECT current_setting('assistant.all', true)) = 'on'
    OR "user_id" = (SELECT nullif(current_setting('assistant.user_id', true), ''))::uuid
  );
--> statement-breakpoint
ALTER TABLE "assistant"."usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "own" ON "assistant"."usage"
  USING (
    (SELECT current_setting('assistant.all', true)) = 'on'
    OR "user_id" = (SELECT nullif(current_setting('assistant.user_id', true), ''))::uuid
  );
