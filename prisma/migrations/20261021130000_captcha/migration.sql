-- Captcha ( src/lib/server/captcha.ts ): one row, its secret encrypted.

-- CreateTable
CREATE TABLE "captcha_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "provider" TEXT NOT NULL DEFAULT 'turnstile',
    "site_key" TEXT NOT NULL DEFAULT '',
    "secret" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'adaptive',
    "trigger_after" INTEGER NOT NULL DEFAULT 3,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "captcha_settings_pkey" PRIMARY KEY ("id")
);

GRANT SELECT, INSERT, UPDATE, DELETE ON captcha_settings TO app_rls;

-- One row, ever: the app reads and writes id 1 ( ONE_ROW ).
ALTER TABLE "captcha_settings" ADD CONSTRAINT "captcha_settings_one_row" CHECK ("id" = 1);
