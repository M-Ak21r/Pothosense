-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "postgis";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('INSPECTOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "ProcessingStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('LOW', 'MEDIUM', 'CRITICAL');

-- CreateEnum
CREATE TYPE "TicketPriority" AS ENUM ('LOW', 'MEDIUM', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'DUPLICATE');

-- CreateEnum
CREATE TYPE "TicketStatus" AS ENUM ('PENDING', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'INSPECTOR',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Photo" (
    "id" UUID NOT NULL,
    "uploadedById" UUID NOT NULL,
    "filePath" TEXT NOT NULL,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(10,6),
    "gpsAccuracy" DECIMAL(8,2),
    "location" geography(Point, 4326),
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processingStatus" "ProcessingStatus" NOT NULL DEFAULT 'PENDING',

    CONSTRAINT "Photo_pkey" PRIMARY KEY ("id")
);

CREATE FUNCTION "sync_photo_location"() RETURNS trigger AS $$
BEGIN
    IF NEW."latitude" IS NULL OR NEW."longitude" IS NULL THEN
        NEW."location" := NULL;
    ELSE
        NEW."location" := ST_SetSRID(
            ST_MakePoint(NEW."longitude"::double precision, NEW."latitude"::double precision),
            4326
        )::geography;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Photo_sync_location"
BEFORE INSERT OR UPDATE OF "latitude", "longitude" ON "Photo"
FOR EACH ROW EXECUTE FUNCTION "sync_photo_location"();

-- CreateTable
CREATE TABLE "PotholeReport" (
    "id" UUID NOT NULL,
    "photoId" UUID NOT NULL,
    "boundingBox" JSONB NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "severity" "Severity" NOT NULL,
    "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PotholeReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceTeam" (
    "id" UUID NOT NULL,
    "teamName" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MaintenanceTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceTicket" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "assignedTeamId" UUID,
    "priority" "TicketPriority" NOT NULL,
    "status" "TicketStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "MaintenanceTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketUpdate" (
    "id" UUID NOT NULL,
    "ticketId" UUID NOT NULL,
    "updatedById" UUID NOT NULL,
    "status" "TicketStatus" NOT NULL,
    "notes" TEXT,
    "evidencePhotoPath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE INDEX "User_createdAt_idx" ON "User"("createdAt");

-- CreateIndex
CREATE INDEX "Photo_uploadedById_idx" ON "Photo"("uploadedById");

-- CreateIndex
CREATE INDEX "Photo_processingStatus_uploadedAt_idx" ON "Photo"("processingStatus", "uploadedAt");

-- CreateIndex
CREATE INDEX "Photo_uploadedAt_idx" ON "Photo"("uploadedAt");

CREATE INDEX "Photo_location_gist_idx" ON "Photo" USING GIST ("location");

-- CreateIndex
CREATE INDEX "PotholeReport_photoId_idx" ON "PotholeReport"("photoId");

-- CreateIndex
CREATE INDEX "PotholeReport_reviewStatus_createdAt_idx" ON "PotholeReport"("reviewStatus", "createdAt");

-- CreateIndex
CREATE INDEX "PotholeReport_severity_createdAt_idx" ON "PotholeReport"("severity", "createdAt");

-- CreateIndex
CREATE INDEX "PotholeReport_reviewedById_idx" ON "PotholeReport"("reviewedById");

-- CreateIndex
CREATE INDEX "MaintenanceTeam_teamName_idx" ON "MaintenanceTeam"("teamName");

-- CreateIndex
CREATE INDEX "MaintenanceTeam_createdAt_idx" ON "MaintenanceTeam"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MaintenanceTicket_reportId_key" ON "MaintenanceTicket"("reportId");

-- CreateIndex
CREATE INDEX "MaintenanceTicket_assignedTeamId_status_idx" ON "MaintenanceTicket"("assignedTeamId", "status");

-- CreateIndex
CREATE INDEX "MaintenanceTicket_status_createdAt_idx" ON "MaintenanceTicket"("status", "createdAt");

-- CreateIndex
CREATE INDEX "MaintenanceTicket_priority_createdAt_idx" ON "MaintenanceTicket"("priority", "createdAt");

-- CreateIndex
CREATE INDEX "TicketUpdate_ticketId_createdAt_idx" ON "TicketUpdate"("ticketId", "createdAt");

-- CreateIndex
CREATE INDEX "TicketUpdate_updatedById_idx" ON "TicketUpdate"("updatedById");

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PotholeReport" ADD CONSTRAINT "PotholeReport_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "Photo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PotholeReport" ADD CONSTRAINT "PotholeReport_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceTicket" ADD CONSTRAINT "MaintenanceTicket_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "PotholeReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceTicket" ADD CONSTRAINT "MaintenanceTicket_assignedTeamId_fkey" FOREIGN KEY ("assignedTeamId") REFERENCES "MaintenanceTeam"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketUpdate" ADD CONSTRAINT "TicketUpdate_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "MaintenanceTicket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketUpdate" ADD CONSTRAINT "TicketUpdate_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
