const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEVERITIES = new Set(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const REVIEW_STATUSES = new Set(["PENDING", "APPROVED", "REJECTED", "DUPLICATE"]);
const PROCESSING_STATUSES = new Set(["PENDING", "PROCESSING", "COMPLETED", "FAILED"]);
const MAX_REVIEW_NOTES_LENGTH = 4000;

export function isValidUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function isCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function parseReportQuery(params) {
  const pageText = params.get("page") || "1";
  const pageSizeText = params.get("pageSize") || "20";
  if (!/^\d+$/.test(pageText) || !/^\d+$/.test(pageSizeText)) return null;
  const page = Number(pageText);
  const pageSize = Number(pageSizeText);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000) return null;
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) return null;

  const severity = params.get("severity") || "";
  const reviewStatus = params.get("reviewStatus") || "";
  const processingStatus = params.get("processingStatus") || "";
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  const search = (params.get("search") || "").trim();
  if (severity && !SEVERITIES.has(severity)) return null;
  if (reviewStatus && !REVIEW_STATUSES.has(reviewStatus)) return null;
  if (processingStatus && !PROCESSING_STATUSES.has(processingStatus)) return null;
  if ((from && !isCalendarDate(from)) || (to && !isCalendarDate(to))) return null;
  if (from && to && from > to) return null;
  if (search.length > 80) return null;

  const uploadedAt = {};
  if (from) uploadedAt.gte = new Date(`${from}T00:00:00.000Z`);
  if (to) {
    const end = new Date(`${to}T00:00:00.000Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    uploadedAt.lt = end;
  }

  const photoFilters = {};
  if (processingStatus) photoFilters.processingStatus = processingStatus;
  if (Object.keys(uploadedAt).length > 0) photoFilters.uploadedAt = uploadedAt;
  return {
    page,
    pageSize,
    search,
    severity,
    whereFilters: {
      ...(reviewStatus ? { reviewStatus } : {}),
      ...(Object.keys(photoFilters).length > 0 ? { photo: photoFilters } : {}),
    },
  };
}

function accessWhere(user) {
  return user.role === "ADMIN" ? {} : { photo: { uploadedById: user.id } };
}

function scopedWhere(user, filters = {}) {
  const ownerFilter = user.role === "ADMIN" ? {} : { uploadedById: user.id };
  const photoFilter = {};
  if (filters.photo?.processingStatus) photoFilter.processingStatus = filters.photo.processingStatus;
  if (filters.photo?.uploadedAt) photoFilter.uploadedAt = filters.photo.uploadedAt;
  if (Object.keys(ownerFilter).length > 0) Object.assign(photoFilter, ownerFilter);
  const reportFilters = Object.fromEntries(
    Object.entries(filters).filter(([key]) => key !== "photo"),
  );
  return {
    ...reportFilters,
    ...(Object.keys(photoFilter).length > 0 ? { photo: photoFilter } : {}),
  };
}

function serializePhotoLocation(photo) {
  return {
    ...photo,
    latitude: photo.latitude === null ? null : Number(photo.latitude),
    longitude: photo.longitude === null ? null : Number(photo.longitude),
    gpsAccuracy: photo.gpsAccuracy === null ? null : Number(photo.gpsAccuracy),
  };
}

export function addSeverityFilter(where, severity) {
  if (!severity) return where;
  const existingAnd = where.AND === undefined
    ? []
    : Array.isArray(where.AND) ? where.AND : [where.AND];
  return {
    ...where,
    AND: [
      ...existingAnd,
      {
        OR: [
          { severity },
          { verifiedSeverity: severity },
        ],
      },
    ],
  };
}

export async function listReports(prisma, user, params) {
  const parsed = parseReportQuery(params);
  if (!parsed) {
    return { status: 400, body: { error: "Invalid report filters or pagination." } };
  }
  const baseWhere = accessWhere(user);
  const where = addSeverityFilter(scopedWhere(user, parsed.whereFilters), parsed.severity);
  if (parsed.search) {
    if (!isValidUuid(parsed.search)) {
      return {
        status: 200,
        body: {
          reports: [],
          pagination: { page: parsed.page, pageSize: parsed.pageSize, total: 0, pageCount: 0 },
          summary: await reportSummary(prisma, baseWhere),
        },
      };
    }
    where.id = parsed.search;
  }

  const [reports, total, summary] = await Promise.all([
    prisma.potholeReport.findMany({
      where,
      select: {
        id: true,
        boundingBox: true,
        confidence: true,
        severity: true,
        reviewStatus: true,
        verifiedSeverity: true,
        reviewedAt: true,
        reviewNotes: true,
        createdAt: true,
        photo: {
          select: {
            id: true,
            uploadedAt: true,
            processingStatus: true,
            latitude: true,
            longitude: true,
            gpsAccuracy: true,
            imageWidth: true,
            imageHeight: true,
            uploadedBy: { select: { id: true, name: true } },
            _count: { select: { reports: true } },
          },
        },
        reviewedBy: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (parsed.page - 1) * parsed.pageSize,
      take: parsed.pageSize,
    }),
    prisma.potholeReport.count({ where }),
    reportSummary(prisma, baseWhere),
  ]);
  return {
    status: 200,
    body: {
      reports: reports.map((report) => ({
        ...report,
        photo: serializePhotoLocation(report.photo),
      })),
      pagination: {
        page: parsed.page,
        pageSize: parsed.pageSize,
        total,
        pageCount: Math.ceil(total / parsed.pageSize),
      },
      summary,
    },
  };
}

async function reportSummary(prisma, where) {
  const statuses = ["PENDING", "APPROVED", "REJECTED"];
  const counts = await Promise.all(statuses.map((reviewStatus) =>
    prisma.potholeReport.count({ where: { ...where, reviewStatus } }),
  ));
  return {
    totalDetections: await prisma.potholeReport.count({ where }),
    pendingReviews: counts[0],
    approvedDetections: counts[1],
    rejectedDetections: counts[2],
  };
}

export async function getReport(prisma, user, id) {
  if (!isValidUuid(id)) return null;
  const report = await prisma.potholeReport.findFirst({
    where: { id, ...accessWhere(user) },
    select: {
      id: true,
      boundingBox: true,
      confidence: true,
      severity: true,
      reviewStatus: true,
      verifiedSeverity: true,
      reviewedAt: true,
      reviewNotes: true,
      createdAt: true,
      reviewedBy: { select: { id: true, name: true } },
      reviewHistory: {
        select: {
          id: true,
          reviewStatus: true,
          verifiedSeverity: true,
          notes: true,
          createdAt: true,
          reviewer: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      },
      photo: {
        select: {
          id: true,
          uploadedAt: true,
          processingStatus: true,
          latitude: true,
          longitude: true,
          gpsAccuracy: true,
          imageWidth: true,
          imageHeight: true,
          uploadedBy: { select: { id: true, name: true } },
          reports: {
            select: {
              id: true,
              boundingBox: true,
              confidence: true,
              severity: true,
              reviewStatus: true,
              verifiedSeverity: true,
              reviewedAt: true,
              createdAt: true,
              reviewedBy: { select: { id: true, name: true } },
              reviewHistory: {
                select: {
                  id: true,
                  reviewStatus: true,
                  verifiedSeverity: true,
                  notes: true,
                  createdAt: true,
                  reviewer: { select: { id: true, name: true } },
                },
                orderBy: { createdAt: "desc" },
              },
            },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          },
        },
      },
    },
  });
  if (!report) return null;
  return {
    ...report,
    photo: serializePhotoLocation(report.photo),
  };
}

export function parseReviewInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { reviewStatus, verifiedSeverity, notes } = body;
  if (!["APPROVED", "REJECTED"].includes(reviewStatus)) return null;
  if (reviewStatus === "APPROVED" && !SEVERITIES.has(verifiedSeverity)) return null;
  if (
    reviewStatus === "REJECTED" &&
    verifiedSeverity !== undefined &&
    verifiedSeverity !== null
  ) return null;
  if (
    verifiedSeverity !== undefined &&
    verifiedSeverity !== null &&
    !SEVERITIES.has(verifiedSeverity)
  ) return null;
  if (notes !== undefined && notes !== null && typeof notes !== "string") return null;
  if (typeof notes === "string" && notes.length > MAX_REVIEW_NOTES_LENGTH) return null;
  return {
    reviewStatus,
    verifiedSeverity: reviewStatus === "APPROVED" ? verifiedSeverity : null,
    notes: typeof notes === "string" && notes.trim() ? notes.trim() : null,
  };
}

export async function reviewReport(prisma, user, id, body) {
  if (user.role !== "ADMIN") return { status: 403, body: { error: "Administrator access required." } };
  const review = parseReviewInput(body);
  if (!review) return { status: 400, body: { error: "Invalid report review." } };
  if (!isValidUuid(id)) return { status: 404, body: { error: "Report not found." } };

  const existing = await prisma.potholeReport.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) return { status: 404, body: { error: "Report not found." } };
  const reviewedAt = new Date();
  await prisma.$transaction(async (transaction) => {
    await transaction.potholeReport.update({
      where: { id },
      data: {
        reviewStatus: review.reviewStatus,
        verifiedSeverity: review.verifiedSeverity,
        reviewedById: user.id,
        reviewedAt,
        reviewNotes: review.notes,
      },
    });
    await transaction.potholeReviewHistory.create({
      data: {
        reportId: id,
        reviewStatus: review.reviewStatus,
        verifiedSeverity: review.verifiedSeverity,
        reviewerId: user.id,
        notes: review.notes,
        createdAt: reviewedAt,
      },
      select: { id: true },
    });
  });
  return {
    status: 200,
    body: {
      reportId: id,
      reviewStatus: review.reviewStatus,
      verifiedSeverity: review.verifiedSeverity,
      reviewedById: user.id,
      reviewedAt,
      reviewNotes: review.notes,
    },
  };
}
