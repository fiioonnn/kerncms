UPDATE "users" SET "name" = COALESCE(NULLIF(trim(regexp_replace(split_part(split_part("email", '@', 1), '+', 1), '[._[:space:]]+', ' ', 'g')), ''), 'Teammitglied')
WHERE "name" IS NULL OR "name" !~ '[^[:space:]]';--> statement-breakpoint
UPDATE "invites" SET "name" = COALESCE(NULLIF(trim(regexp_replace(split_part(split_part("email", '@', 1), '+', 1), '[._[:space:]]+', ' ', 'g')), ''), 'Teammitglied')
WHERE "name" IS NULL OR "name" !~ '[^[:space:]]';--> statement-breakpoint
ALTER TABLE "invites" ALTER COLUMN "name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invite_name_present" CHECK ("invites"."name" ~ '[^[:space:]]');--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "user_name_present" CHECK ("users"."name" ~ '[^[:space:]]');