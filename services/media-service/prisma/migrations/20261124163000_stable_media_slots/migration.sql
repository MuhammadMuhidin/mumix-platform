ALTER TABLE "MediaAsset" ADD COLUMN "slotId" UUID;
CREATE INDEX "MediaAsset_orderId_slotId_idx" ON "MediaAsset"("orderId", "slotId");
