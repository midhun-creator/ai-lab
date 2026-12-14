-- CreateEnum
CREATE TYPE "ExamKind" AS ENUM ('INTERNAL', 'MODEL', 'END_SEMESTER', 'SUPPLEMENTARY');

-- CreateTable
CREATE TABLE "question_papers" (
    "id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "ExamKind" NOT NULL,
    "held_on" DATE NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "max_marks" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "file_url" TEXT,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "question_papers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "question_papers_course_id_held_on_idx" ON "question_papers"("course_id", "held_on");

-- AddForeignKey
ALTER TABLE "question_papers" ADD CONSTRAINT "question_papers_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
