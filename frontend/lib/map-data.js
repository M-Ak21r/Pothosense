const MAX_PAGE = 1_000_000;
const MAX_PAGE_SIZE = 500;
const ACTIVE_TICKET_STATUSES = new Set(["OPEN", "ASSIGNED", "IN_PROGRESS"]);
const SEVERITIES = new Set(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const REVIEW_STATUSES = new Set(["PENDING", "APPROVED", "REJECTED"]);
const TICKET_STATUSES = new Set([
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLVED",
  "CANCELLED",
]);

export function parseMapQuery(params) {
  const allowed = new Set(["page", "pageSize"]);
  const seen = new Set();
  for (const [key] of params) {
    if (!allowed.has(key) || seen.has(key)) return null;
    seen.add(key);
  }

  const pageText = params.get("page") || "1";
  const pageSizeText = params.get("pageSize") || "500";
  if (!/^\d+$/.test(pageText) || !/^\d+$/.test(pageSizeText)) return null;
  const page = Number(pageText);
  const pageSize = Number(pageSizeText);
  if (!Number.isSafeInteger(page) || page < 1 || page > MAX_PAGE) return null;
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) return null;
  return { page, pageSize };
}

export function hasValidCoordinates(report) {
  return Number.isFinite(report.latitude) &&
    Number.isFinite(report.longitude) &&
    report.latitude >= -90 && report.latitude <= 90 &&
    report.longitude >= -180 && report.longitude <= 180;
}

export function filterMapReports(reports, filters) {
  return reports.filter((report) =>
    hasValidCoordinates(report) &&
    (!filters.severity ||
      (SEVERITIES.has(filters.severity) &&
        (report.verifiedSeverity || report.severity) === filters.severity)) &&
    (!filters.reviewStatus ||
      (REVIEW_STATUSES.has(filters.reviewStatus) &&
        report.reviewStatus === filters.reviewStatus)) &&
    (!filters.maintenanceStatus ||
      (filters.maintenanceStatus === "NO_TICKET"
        ? !report.ticket
        : TICKET_STATUSES.has(filters.maintenanceStatus) &&
          report.ticket?.status === filters.maintenanceStatus)),
  );
}

export function summarizeMapReports(reports) {
  const summary = {
    totalMapped: 0,
    severity: { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 },
    withoutTicket: 0,
    activeTickets: 0,
  };
  for (const report of reports) {
    if (!hasValidCoordinates(report)) continue;
    summary.totalMapped += 1;
    summary.severity[report.verifiedSeverity || report.severity] += 1;
    if (!report.ticket) summary.withoutTicket += 1;
    else if (ACTIVE_TICKET_STATUSES.has(report.ticket.status)) summary.activeTickets += 1;
  }
  return summary;
}

export async function listMapReports(prisma, user, params) {
  const parsed = parseMapQuery(params);
  if (!parsed) return { status: 400, body: { error: "Invalid map pagination." } };

  const where = {
    photo: {
      ...(user.role === "ADMIN" ? {} : { uploadedById: user.id }),
      latitude: { gte: -90, lte: 90 },
      longitude: { gte: -180, lte: 180 },
    },
  };
  const [reports, total] = await Promise.all([
    prisma.potholeReport.findMany({
      where,
      select: {
        id: true,
        confidence: true,
        severity: true,
        verifiedSeverity: true,
        reviewStatus: true,
        photo: { select: { latitude: true, longitude: true } },
        ticket: { select: { id: true, status: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (parsed.page - 1) * parsed.pageSize,
      take: parsed.pageSize,
    }),
    prisma.potholeReport.count({ where }),
  ]);
  return {
    status: 200,
    body: {
      reports: reports.map((report) => ({
        id: report.id,
        confidence: report.confidence,
        severity: report.severity,
        verifiedSeverity: report.verifiedSeverity,
        reviewStatus: report.reviewStatus,
        latitude: Number(report.photo.latitude),
        longitude: Number(report.photo.longitude),
        imageUrl: `/api/reports/${report.id}/image`,
        ticket: report.ticket,
      })),
      pagination: {
        page: parsed.page,
        pageSize: parsed.pageSize,
        total,
        pageCount: Math.ceil(total / parsed.pageSize),
      },
    },
  };
}
