-- Scheduled jobs' last runs ( src/lib/server/jobs ): deployment-wide, written by the app.

-- CreateTable
CREATE TABLE "job_runs" (
    "name" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL,
    "finished_at" TIMESTAMPTZ,
    "ok" BOOLEAN,
    "count" INTEGER,
    "error" TEXT,

    CONSTRAINT "job_runs_pkey" PRIMARY KEY ("name")
);

-- The app records runs; it never removes one ( revoked first, like the audit log ).
REVOKE ALL ON job_runs FROM app_rls;
GRANT SELECT, INSERT, UPDATE ON job_runs TO app_rls;
