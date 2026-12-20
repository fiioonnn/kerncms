ALTER TABLE "users" ADD COLUMN "plugin_access" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bootstrap_admin" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE "users" SET "bootstrap_admin" = true WHERE "is_admin" AND (SELECT count(*) FROM "users" WHERE "is_admin") = 1;
