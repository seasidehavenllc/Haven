-- Buyer reviews: seller replies, moderation, edits
ALTER TABLE "Review" ADD COLUMN "sellerReply" TEXT,
ADD COLUMN "sellerRepliedAt" TIMESTAMP(3),
ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

DROP INDEX "Review_productId_idx";
CREATE INDEX "Review_productId_hidden_createdAt_idx" ON "Review"("productId", "hidden", "createdAt");
