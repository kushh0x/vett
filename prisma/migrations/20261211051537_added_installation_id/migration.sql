/*
  Warnings:

  - A unique constraint covering the columns `[githubInstallationId]` on the table `users` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Repository" ADD COLUMN     "installationId" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "githubInstallationId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "users_githubInstallationId_key" ON "users"("githubInstallationId");
