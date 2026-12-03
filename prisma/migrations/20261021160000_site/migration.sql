-- The public site's words ( src/lib/server/site.ts ): the footer's details, and its pages.

-- CreateTable
CREATE TABLE "site_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "tagline" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "links" JSONB NOT NULL DEFAULT '{}',
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_pages" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "key" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "body" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_pages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "site_pages_key_locale_key" ON "site_pages"("key", "locale");

GRANT SELECT, INSERT, UPDATE, DELETE ON site_settings, site_pages TO app_rls;

-- One row, ever: the app reads and writes id 1 ( ONE_ROW ).
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_one_row" CHECK ("id" = 1);
