/*
  Warnings:

  - A unique constraint covering the columns `[pullRequestId,commitSha]` on the table `Review` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `commitSha` to the `Review` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "Review_pullRequestId_key";

-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "commitSha" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Review_pullRequestId_commitSha_key" ON "Review"("pullRequestId", "commitSha");
