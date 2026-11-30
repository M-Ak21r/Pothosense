-- Align the existing ticket enums with the Stage 6 maintenance workflow.
ALTER TYPE "TicketPriority" RENAME VALUE 'CRITICAL' TO 'URGENT';
ALTER TYPE "TicketPriority" ADD VALUE 'HIGH' BEFORE 'URGENT';
ALTER TYPE "TicketStatus" RENAME VALUE 'PENDING' TO 'OPEN';
ALTER TYPE "TicketStatus" ADD VALUE 'CANCELLED';

ALTER TABLE "MaintenanceTeam"
    ADD COLUMN "contactEmail" TEXT,
    ADD COLUMN "contactPhone" TEXT,
    ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "MaintenanceTicket"
    ALTER COLUMN "status" SET DEFAULT 'OPEN',
    ADD COLUMN "createdById" UUID,
    ADD COLUMN "assignedById" UUID,
    ADD COLUMN "notes" TEXT,
    ADD COLUMN "assignedAt" TIMESTAMP(3);

ALTER TABLE "TicketUpdate"
    RENAME COLUMN "status" TO "newStatus";

ALTER TABLE "TicketUpdate"
    ALTER COLUMN "newStatus" DROP NOT NULL,
    ADD COLUMN "previousStatus" "TicketStatus",
    ADD COLUMN "previousTeamId" UUID,
    ADD COLUMN "newTeamId" UUID,
    ADD COLUMN "previousPriority" "TicketPriority",
    ADD COLUMN "newPriority" "TicketPriority";

CREATE INDEX "MaintenanceTicket_createdById_idx" ON "MaintenanceTicket"("createdById");
CREATE INDEX "MaintenanceTicket_assignedById_idx" ON "MaintenanceTicket"("assignedById");

ALTER TABLE "MaintenanceTicket"
    ADD CONSTRAINT "MaintenanceTicket_createdById_fkey"
        FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT "MaintenanceTicket_assignedById_fkey"
        FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
