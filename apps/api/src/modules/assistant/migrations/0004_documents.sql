CREATE TABLE "assistant"."chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"hotel_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('spanish', translate(lower(title || ' ' || content), 'áéíóúü', 'aeiouu')) || to_tsvector('english', title || ' ' || content)) STORED
);
--> statement-breakpoint
CREATE TABLE "assistant"."documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hotel_id" uuid NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assistant"."chunks" ADD CONSTRAINT "chunks_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "assistant"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chunks_document_id_index" ON "assistant"."chunks" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "chunks_search_index" ON "assistant"."chunks" USING gin ("search");--> statement-breakpoint
CREATE INDEX "documents_hotel_id_index" ON "assistant"."documents" USING btree ("hotel_id");