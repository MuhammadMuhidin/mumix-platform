CREATE TYPE "MediaKind" AS ENUM ('PHOTO', 'VIDEO');

CREATE TYPE "MediaStatus" AS ENUM ('PENDING', 'ATTACHED', 'REPLACING', 'ORPHANED');

CREATE TABLE "MediaOrder" (
    "id" UUID NOT NULL,
    CONSTRAINT "MediaOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MediaAsset" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "kind" "MediaKind" NOT NULL,
    "status" "MediaStatus" NOT NULL DEFAULT 'PENDING',
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "replacesId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orphanedAt" TIMESTAMP(3),
    "stagingDeletedAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MediaAsset_upload_limits_check" CHECK (
        "sizeBytes" > 0 AND (
            ("kind" = 'PHOTO' AND "contentType" IN ('image/jpeg', 'image/png', 'image/webp') AND "sizeBytes" <= 5242880)
            OR ("kind" = 'VIDEO' AND "contentType" = 'video/mp4' AND "sizeBytes" <= 52428800)
        )
    ),
    CONSTRAINT "MediaAsset_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MediaOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "MediaAsset_replacesId_fkey" FOREIGN KEY ("replacesId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MediaAsset_replacesId_key" ON "MediaAsset"("replacesId");
CREATE INDEX "MediaAsset_orderId_kind_status_idx" ON "MediaAsset"("orderId", "kind", "status");
CREATE INDEX "MediaAsset_status_createdAt_idx" ON "MediaAsset"("status", "createdAt");
CREATE INDEX "MediaAsset_status_orphanedAt_idx" ON "MediaAsset"("status", "orphanedAt");
CREATE INDEX "MediaAsset_status_processedAt_idx" ON "MediaAsset"("status", "processedAt");
