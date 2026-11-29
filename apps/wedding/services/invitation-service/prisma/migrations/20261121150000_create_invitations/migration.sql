-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('ASSIGNED', 'LIVE', 'EXPIRED');

-- CreateEnum
CREATE TYPE "Attendance" AS ENUM ('HADIR', 'TIDAK_HADIR');

-- CreateEnum
CREATE TYPE "OrderTransition" AS ENUM ('LIVE', 'EXPIRED');

-- CreateTable
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "themeId" TEXT NOT NULL,
    "slug" VARCHAR(60) NOT NULL,
    "content" JSONB NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'ASSIGNED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "orderVersion" INTEGER NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "expiredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuestWish" (
    "id" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestWish_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuestRsvp" (
    "id" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "attendance" "Attendance" NOT NULL,
    "guestCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestRsvp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderStatusEvent" (
    "invitationId" UUID NOT NULL,
    "orderVersion" INTEGER NOT NULL,
    "status" "OrderTransition" NOT NULL,
    "requestId" TEXT NOT NULL,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderStatusEvent_pkey" PRIMARY KEY ("invitationId","orderVersion")
);

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_orderId_key" ON "Invitation"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_slug_key" ON "Invitation"("slug");

-- CreateIndex
CREATE INDEX "GuestWish_invitationId_createdAt_id_idx" ON "GuestWish"("invitationId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "GuestRsvp_invitationId_createdAt_id_idx" ON "GuestRsvp"("invitationId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "OrderStatusEvent_nextAttemptAt_idx" ON "OrderStatusEvent"("nextAttemptAt");

-- AddForeignKey
ALTER TABLE "GuestWish" ADD CONSTRAINT "GuestWish_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestRsvp" ADD CONSTRAINT "GuestRsvp_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderStatusEvent" ADD CONSTRAINT "OrderStatusEvent_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
