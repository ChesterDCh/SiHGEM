-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "accessPermissions" JSONB,
ADD COLUMN     "accessRole" TEXT,
ADD COLUMN     "pendingApproval" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pendingPermissions" JSONB,
ADD COLUMN     "pendingRole" TEXT;
