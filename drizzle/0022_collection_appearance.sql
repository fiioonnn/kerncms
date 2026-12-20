CREATE TABLE "collection_appearance" (
	"site_id" uuid NOT NULL,
	"collection_key" text NOT NULL,
	"icon" text,
	"color" text NOT NULL,
	CONSTRAINT "collection_appearance_site_id_collection_key_pk" PRIMARY KEY("site_id","collection_key")
);
--> statement-breakpoint
ALTER TABLE "collection_appearance" ADD CONSTRAINT "collection_appearance_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;