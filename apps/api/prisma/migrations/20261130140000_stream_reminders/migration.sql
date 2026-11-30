-- AlterTable
ALTER TABLE "Livestream" ADD COLUMN     "reminderSentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "StreamReminder" (
    "userId" TEXT NOT NULL,
    "streamId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StreamReminder_pkey" PRIMARY KEY ("userId","streamId")
);

-- CreateIndex
CREATE INDEX "StreamReminder_streamId_idx" ON "StreamReminder"("streamId");

-- AddForeignKey
ALTER TABLE "StreamReminder" ADD CONSTRAINT "StreamReminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StreamReminder" ADD CONSTRAINT "StreamReminder_streamId_fkey" FOREIGN KEY ("streamId") REFERENCES "Livestream"("id") ON DELETE CASCADE ON UPDATE CASCADE;
