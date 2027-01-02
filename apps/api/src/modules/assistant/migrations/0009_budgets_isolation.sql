-- Limits are the platform's: seen and set only when no one person or hotel is the one asking.
GRANT SELECT, INSERT, UPDATE ON "assistant"."budgets" TO hostaria_assistant;--> statement-breakpoint
ALTER TABLE "assistant"."budgets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "platform" ON "assistant"."budgets"
  USING (current_setting('assistant.all', true) = 'on');
