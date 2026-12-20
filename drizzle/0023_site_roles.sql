CREATE TABLE "site_roles" (
	"site_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"permissions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "site_roles_site_id_id_pk" PRIMARY KEY("site_id","id")
);
--> statement-breakpoint
ALTER TABLE "invites" ADD COLUMN "custom_role_id" uuid;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "custom_role_id" uuid;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "extras" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "site_roles" ADD CONSTRAINT "site_roles_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "site_role_name" ON "site_roles" USING btree ("site_id",lower("name"));--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_site_id_custom_role_id_site_roles_site_id_id_fk" FOREIGN KEY ("site_id","custom_role_id") REFERENCES "public"."site_roles"("site_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_site_id_custom_role_id_site_roles_site_id_id_fk" FOREIGN KEY ("site_id","custom_role_id") REFERENCES "public"."site_roles"("site_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invite_custom_viewer" CHECK ("invites"."custom_role_id" is null or "invites"."role" = 'viewer');--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "member_custom_viewer" CHECK ("memberships"."custom_role_id" is null or "memberships"."role" = 'viewer');