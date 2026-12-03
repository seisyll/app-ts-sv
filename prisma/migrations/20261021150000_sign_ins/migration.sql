-- Sign-in attempts ( src/lib/server/sign-ins.ts ): every try, its outcome and where it came from.

-- CreateTable
CREATE TABLE "sign_in_events" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID,
    "email" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "ip" TEXT,
    "user_agent" TEXT,

    CONSTRAINT "sign_in_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sign_in_events_at_idx" ON "sign_in_events"("at");

-- CreateIndex
CREATE INDEX "sign_in_events_user_id_at_idx" ON "sign_in_events"("user_id", "at");

-- AddForeignKey
ALTER TABLE "sign_in_events" ADD CONSTRAINT "sign_in_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


GRANT SELECT, INSERT, UPDATE, DELETE ON sign_in_events TO app_rls;
