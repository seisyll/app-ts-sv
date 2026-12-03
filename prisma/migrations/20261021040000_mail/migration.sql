-- Mail ( src/lib/server/mail ): the workspace's SMTP server, its own wording per email, and
-- an email switch per notification type.

-- AlterTable
ALTER TABLE "notification_preferences" ADD COLUMN     "email" BOOLEAN;

-- CreateTable
CREATE TABLE "mail_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "host" TEXT NOT NULL,
    "port" INTEGER NOT NULL,
    "security" TEXT NOT NULL DEFAULT 'starttls',
    "username" TEXT,
    "password" TEXT,
    "from_name" TEXT NOT NULL,
    "from_email" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mail_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mail_templates" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "key" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mail_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mail_templates_key_locale_key" ON "mail_templates"("key", "locale");

-- The SMTP password column holds ciphertext only.
GRANT SELECT, INSERT, UPDATE, DELETE ON mail_settings, mail_templates TO app_rls;

-- One row, ever: the app reads and writes id 1 ( ONE_ROW ).
ALTER TABLE "mail_settings" ADD CONSTRAINT "mail_settings_one_row" CHECK ("id" = 1);
