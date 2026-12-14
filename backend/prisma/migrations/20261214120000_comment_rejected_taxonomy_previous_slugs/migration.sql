-- Former taxonomy slugs so old category/tag URLs can redirect.
-- (The REJECTED enum value lives in the previous migration: ALTER TYPE
-- ADD VALUE cannot run inside a multi-statement migration.)
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "previousSlugs" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "Tag" ADD COLUMN IF NOT EXISTS "previousSlugs" TEXT[] NOT NULL DEFAULT '{}';
