-- AlterTable
ALTER TABLE "batches" ADD COLUMN     "admission_year" INTEGER,
ADD COLUMN     "advisor_id" UUID,
ADD COLUMN     "capacity" INTEGER;

-- AlterTable
ALTER TABLE "departments" ADD COLUMN     "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "email" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "phone" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "programs" ADD COLUMN     "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "total_credits" INTEGER;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "phone" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "batch_transfers" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "from_batch_id" UUID,
    "to_batch_id" UUID NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "by_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_errors" (
    "id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "status" INTEGER NOT NULL,
    "message" TEXT NOT NULL,
    "trace_id" TEXT,
    "user_id" UUID,

    CONSTRAINT "system_errors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "batch_transfers_student_id_at_idx" ON "batch_transfers"("student_id", "at");

-- CreateIndex
CREATE INDEX "system_errors_at_idx" ON "system_errors"("at");

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_transfers" ADD CONSTRAINT "batch_transfers_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_transfers" ADD CONSTRAINT "batch_transfers_from_batch_id_fkey" FOREIGN KEY ("from_batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_transfers" ADD CONSTRAINT "batch_transfers_to_batch_id_fkey" FOREIGN KEY ("to_batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_transfers" ADD CONSTRAINT "batch_transfers_by_id_fkey" FOREIGN KEY ("by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
