-- Lab work is code only: Code → Code review → Verified. The digital record is removed.
-- Existing submissions, versions and reviews are kept; only the record's written fields go.

-- Records that were never submitted (drafts) have nothing left to review.
DELETE FROM "lab_records" WHERE "current_version_no" = 0;

-- Statuses: no drafts; "approved" was still with the teacher, so it becomes "in review".
CREATE TYPE "LabStatus" AS ENUM ('NOT_STARTED', 'SUBMITTED', 'IN_REVIEW', 'CORRECTION_REQUESTED', 'VERIFIED');
ALTER TABLE "lab_records" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "lab_records" ALTER COLUMN "status" TYPE "LabStatus" USING (
  CASE "status"::text WHEN 'DRAFT' THEN 'NOT_STARTED' WHEN 'APPROVED' THEN 'IN_REVIEW' ELSE "status"::text END
)::"LabStatus";
ALTER TABLE "lab_records" ALTER COLUMN "status" SET DEFAULT 'NOT_STARTED';
DROP TYPE "LabRecordStatus";

-- Review decisions: approving is no longer a separate step.
CREATE TYPE "LabReviewDecision_new" AS ENUM ('COMMENT', 'CORRECTION', 'VERIFY');
ALTER TABLE "lab_reviews" ALTER COLUMN "decision" TYPE "LabReviewDecision_new" USING (
  CASE "decision"::text WHEN 'APPROVE' THEN 'COMMENT' ELSE "decision"::text END
)::"LabReviewDecision_new";
DROP TYPE "LabReviewDecision";
ALTER TYPE "LabReviewDecision_new" RENAME TO "LabReviewDecision";

-- The record's written parts.
ALTER TABLE "lab_records" DROP COLUMN "draft", DROP COLUMN "draft_saved_at";
ALTER TABLE "lab_record_versions" DROP COLUMN "fields";

-- lab_records → lab_submissions
ALTER TABLE "lab_records" RENAME TO "lab_submissions";
ALTER TABLE "lab_submissions" RENAME CONSTRAINT "lab_records_pkey" TO "lab_submissions_pkey";
ALTER TABLE "lab_submissions" RENAME CONSTRAINT "lab_records_experiment_id_fkey" TO "lab_submissions_experiment_id_fkey";
ALTER TABLE "lab_submissions" RENAME CONSTRAINT "lab_records_student_id_fkey" TO "lab_submissions_student_id_fkey";
ALTER INDEX "lab_records_student_id_idx" RENAME TO "lab_submissions_student_id_idx";
ALTER INDEX "lab_records_experiment_id_student_id_key" RENAME TO "lab_submissions_experiment_id_student_id_key";

-- lab_record_versions → lab_submission_versions
ALTER TABLE "lab_record_versions" RENAME TO "lab_submission_versions";
ALTER TABLE "lab_submission_versions" RENAME COLUMN "lab_record_id" TO "lab_submission_id";
ALTER TABLE "lab_submission_versions" RENAME CONSTRAINT "lab_record_versions_pkey" TO "lab_submission_versions_pkey";
ALTER TABLE "lab_submission_versions" RENAME CONSTRAINT "lab_record_versions_lab_record_id_fkey" TO "lab_submission_versions_lab_submission_id_fkey";
ALTER INDEX "lab_record_versions_lab_record_id_version_no_key" RENAME TO "lab_submission_versions_lab_submission_id_version_no_key";

-- lab_reviews now point at submissions
ALTER TABLE "lab_reviews" RENAME COLUMN "lab_record_id" TO "lab_submission_id";
ALTER TABLE "lab_reviews" RENAME CONSTRAINT "lab_reviews_lab_record_id_fkey" TO "lab_reviews_lab_submission_id_fkey";
ALTER INDEX "lab_reviews_lab_record_id_idx" RENAME TO "lab_reviews_lab_submission_id_idx";
