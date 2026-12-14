-- CreateEnum
CREATE TYPE "AssessmentKind" AS ENUM ('THEORY', 'PRACTICAL');

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "assessment" "AssessmentKind" NOT NULL DEFAULT 'THEORY';

-- CreateTable
CREATE TABLE "assessment_marks" (
    "course_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "component" TEXT NOT NULL,
    "marks" DECIMAL(5,2) NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assessment_marks_pkey" PRIMARY KEY ("course_id","student_id","component")
);

-- CreateIndex
CREATE INDEX "assessment_marks_student_id_idx" ON "assessment_marks"("student_id");

-- AddForeignKey
ALTER TABLE "assessment_marks" ADD CONSTRAINT "assessment_marks_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_marks" ADD CONSTRAINT "assessment_marks_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_marks" ADD CONSTRAINT "assessment_marks_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
