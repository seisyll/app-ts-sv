-- Appearance ( src/lib/appearance.ts ): a workspace default and personal overrides.

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "appearance_palette" TEXT,
ADD COLUMN     "appearance_radius" TEXT,
ADD COLUMN     "appearance_style" TEXT;

-- CreateTable
CREATE TABLE "appearance_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "palette" TEXT NOT NULL DEFAULT 'neutral',
    "style" TEXT NOT NULL DEFAULT 'vega',
    "radius" TEXT NOT NULL DEFAULT 'medium',
    "allow_user_override" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appearance_settings_pkey" PRIMARY KEY ("id")
);

GRANT SELECT, INSERT, UPDATE, DELETE ON appearance_settings TO app_rls;

-- One row, ever: the app reads and writes id 1 ( ONE_ROW ).
ALTER TABLE "appearance_settings" ADD CONSTRAINT "appearance_settings_one_row" CHECK ("id" = 1);
