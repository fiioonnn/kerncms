CREATE TABLE "aquisa_connection" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"url" text NOT NULL,
	"client_id" text NOT NULL,
	"token" text NOT NULL,
	"connected_by" uuid,
	"connected_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "aquisa_id" text;--> statement-breakpoint
ALTER TABLE "aquisa_connection" ADD CONSTRAINT "aquisa_connection_connected_by_users_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_aquisaId_unique" UNIQUE("aquisa_id");