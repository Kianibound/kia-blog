-- Meta description for search engines; nullable, existing rows stay valid.
ALTER TABLE "Post" ADD COLUMN "description" TEXT;
