-- CreateEnum
CREATE TYPE "IntegritySource" AS ENUM ('LAB', 'ASSIGNMENT');

-- CreateEnum
CREATE TYPE "IntegrityRunStatus" AS ENUM ('RUNNING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "IntegrityMatchKind" AS ENUM ('EXACT', 'RENAMED', 'PARTIAL');

-- CreateEnum
CREATE TYPE "IntegrityVerdict" AS ENUM ('PENDING', 'DISMISSED', 'CONFIRMED', 'NEEDS_TALK');

-- CreateTable
CREATE TABLE "integrity_runs" (
    "id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "activity_id" UUID NOT NULL,
    "source" "IntegritySource" NOT NULL,
    "status" "IntegrityRunStatus" NOT NULL DEFAULT 'RUNNING',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "pairs_compared" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "started_by_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "integrity_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integrity_entries" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "tokens" INTEGER NOT NULL,
    "lines" INTEGER NOT NULL,
    "skipped" TEXT,

    CONSTRAINT "integrity_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integrity_pairs" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "a_id" UUID NOT NULL,
    "b_id" UUID NOT NULL,
    "score" INTEGER NOT NULL,
    "coverage_a" INTEGER NOT NULL,
    "coverage_b" INTEGER NOT NULL,
    "kind" "IntegrityMatchKind" NOT NULL,
    "matched_tokens" INTEGER NOT NULL,
    "longest_run" INTEGER NOT NULL,
    "verdict" "IntegrityVerdict" NOT NULL DEFAULT 'PENDING',
    "note" TEXT NOT NULL DEFAULT '',
    "verdict_by_id" UUID,
    "verdict_at" TIMESTAMPTZ(3),

    CONSTRAINT "integrity_pairs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integrity_regions" (
    "id" UUID NOT NULL,
    "pair_id" UUID NOT NULL,
    "a_start" INTEGER NOT NULL,
    "a_end" INTEGER NOT NULL,
    "b_start" INTEGER NOT NULL,
    "b_end" INTEGER NOT NULL,
    "tokens" INTEGER NOT NULL,

    CONSTRAINT "integrity_regions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "integrity_runs_activity_id_started_at_idx" ON "integrity_runs"("activity_id", "started_at");

-- CreateIndex
CREATE INDEX "integrity_runs_course_id_idx" ON "integrity_runs"("course_id");

-- CreateIndex
CREATE UNIQUE INDEX "integrity_entries_run_id_student_id_key" ON "integrity_entries"("run_id", "student_id");

-- CreateIndex
CREATE INDEX "integrity_pairs_run_id_score_idx" ON "integrity_pairs"("run_id", "score");

-- CreateIndex
CREATE UNIQUE INDEX "integrity_pairs_run_id_a_id_b_id_key" ON "integrity_pairs"("run_id", "a_id", "b_id");

-- CreateIndex
CREATE INDEX "integrity_regions_pair_id_idx" ON "integrity_regions"("pair_id");

-- AddForeignKey
ALTER TABLE "integrity_runs" ADD CONSTRAINT "integrity_runs_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_runs" ADD CONSTRAINT "integrity_runs_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_runs" ADD CONSTRAINT "integrity_runs_started_by_id_fkey" FOREIGN KEY ("started_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_entries" ADD CONSTRAINT "integrity_entries_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "integrity_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_entries" ADD CONSTRAINT "integrity_entries_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_pairs" ADD CONSTRAINT "integrity_pairs_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "integrity_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_pairs" ADD CONSTRAINT "integrity_pairs_a_id_fkey" FOREIGN KEY ("a_id") REFERENCES "integrity_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_pairs" ADD CONSTRAINT "integrity_pairs_b_id_fkey" FOREIGN KEY ("b_id") REFERENCES "integrity_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_pairs" ADD CONSTRAINT "integrity_pairs_verdict_by_id_fkey" FOREIGN KEY ("verdict_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrity_regions" ADD CONSTRAINT "integrity_regions_pair_id_fkey" FOREIGN KEY ("pair_id") REFERENCES "integrity_pairs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
