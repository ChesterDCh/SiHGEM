-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "carnetVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "pendingDeletion" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pendingDeletionAt" TIMESTAMP(3),
ADD COLUMN     "pendingDeletionById" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "credentialsSet" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "employeeId" TEXT;

-- CreateIndex
CREATE INDEX "employees_idNumber_idx" ON "employees"("idNumber");

-- CreateIndex
CREATE UNIQUE INDEX "users_employeeId_key" ON "users"("employeeId");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
