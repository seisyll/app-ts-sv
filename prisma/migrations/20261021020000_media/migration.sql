-- Media ( src/lib/server/media.ts ): one row per uploaded file; the bytes live under UPLOAD_ROOT.

-- CreateEnum
CREATE TYPE "media_kind" AS ENUM ('image', 'document');

-- CreateTable
CREATE TABLE "media" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "kind" "media_kind" NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "uploader_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "media_kind_created_at_idx" ON "media"("kind", "created_at");

-- AddForeignKey
ALTER TABLE "media" ADD CONSTRAINT "media_uploader_id_fkey" FOREIGN KEY ("uploader_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


GRANT SELECT, INSERT, UPDATE, DELETE ON media TO app_rls;
