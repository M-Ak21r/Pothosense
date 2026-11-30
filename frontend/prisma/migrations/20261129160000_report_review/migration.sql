ALTER TABLE "Photo"
ADD COLUMN "imageWidth" INTEGER,
ADD COLUMN "imageHeight" INTEGER;

ALTER TABLE "PotholeReport"
ADD COLUMN "verifiedSeverity" "Severity",
ADD COLUMN "reviewedAt" TIMESTAMP(3),
ADD COLUMN "reviewNotes" TEXT;

CREATE TABLE "PotholeReviewHistory" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "reviewStatus" "ReviewStatus" NOT NULL,
    "verifiedSeverity" "Severity",
    "reviewerId" UUID NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PotholeReviewHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PotholeReviewHistory_reportId_createdAt_idx"
ON "PotholeReviewHistory"("reportId", "createdAt");

CREATE INDEX "PotholeReviewHistory_reviewerId_createdAt_idx"
ON "PotholeReviewHistory"("reviewerId", "createdAt");

ALTER TABLE "PotholeReviewHistory"
ADD CONSTRAINT "PotholeReviewHistory_reportId_fkey"
FOREIGN KEY ("reportId") REFERENCES "PotholeReport"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PotholeReviewHistory"
ADD CONSTRAINT "PotholeReviewHistory_reviewerId_fkey"
FOREIGN KEY ("reviewerId") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
