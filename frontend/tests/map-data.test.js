import assert from "node:assert/strict";
import { it } from "node:test";
import {
  filterMapReports,
  hasValidCoordinates,
  listMapReports,
  parseMapQuery,
  summarizeMapReports,
} from "../lib/map-data.js";

const inspector = { id: "11111111-1111-4111-8111-111111111111", role: "INSPECTOR" };
const admin = { id: "22222222-2222-4222-8222-222222222222", role: "ADMIN" };
const ownReportId = "33333333-3333-4333-8333-333333333333";
const otherReportId = "44444444-4444-4444-8444-444444444444";

function mapReport(id, {
  severity = "LOW",
  verifiedSeverity = null,
  reviewStatus = "PENDING",
  latitude = 43.6532,
  longitude = -79.3832,
  ticket = null,
  uploadedById = inspector.id,
} = {}) {
  return {
    id,
    confidence: 0.91,
    severity,
    verifiedSeverity,
    reviewStatus,
    latitude,
    longitude,
    photo: { latitude, longitude, uploadedById },
    ticket,
  };
}

function mapPrisma(reports) {
  let query;
  return {
    getQuery: () => query,
    potholeReport: {
      findMany: async (args) => {
        query = args;
        return reports
          .filter((report) =>
            Object.entries(args.where.photo).every(([key, condition]) => {
              if (key === "latitude" || key === "longitude") {
                const value = report.photo[key];
                return value !== null && value >= condition.gte && value <= condition.lte;
              }
              return report.photo[key] === condition;
            }),
          )
          .slice(args.skip, args.skip + args.take);
      },
      count: async ({ where }) => reports.filter((report) =>
        Object.entries(where.photo).every(([key, condition]) => {
          if (key === "latitude" || key === "longitude") {
            const value = report.photo[key];
            return value !== null && value >= condition.gte && value <= condition.lte;
          }
          return report.photo[key] === condition;
        }),
      ).length,
    },
  };
}

it("validates map pagination and rejects unknown, duplicate, or out-of-range parameters", () => {
  assert.deepEqual(parseMapQuery(new URLSearchParams("page=2&pageSize=50")), {
    page: 2,
    pageSize: 50,
  });
  assert.deepEqual(parseMapQuery(new URLSearchParams()), { page: 1, pageSize: 500 });
  assert.equal(parseMapQuery(new URLSearchParams("page=0")), null);
  assert.equal(parseMapQuery(new URLSearchParams("pageSize=501")), null);
  assert.equal(parseMapQuery(new URLSearchParams("page=1&page=2")), null);
  assert.equal(parseMapQuery(new URLSearchParams("severity=HIGH")), null);
});

it("returns only valid GPS reports and applies administrator or inspector ownership in Prisma", async () => {
  const reports = [
    mapReport(ownReportId),
    mapReport(otherReportId, { uploadedById: admin.id, severity: "HIGH" }),
    mapReport("55555555-5555-4555-8555-555555555555", { latitude: null }),
    mapReport("66666666-6666-4666-8666-666666666666", { longitude: 181 }),
  ];
  const inspectorPrisma = mapPrisma(reports);
  const inspectorResult = await listMapReports(
    inspectorPrisma,
    inspector,
    new URLSearchParams("page=1&pageSize=1"),
  );
  assert.deepEqual(inspectorPrisma.getQuery().where, {
    photo: {
      uploadedById: inspector.id,
      latitude: { gte: -90, lte: 90 },
      longitude: { gte: -180, lte: 180 },
    },
  });
  assert.equal(inspectorResult.body.pagination.total, 1);
  assert.equal(inspectorResult.body.pagination.pageCount, 1);
  assert.equal(inspectorResult.body.reports[0].id, ownReportId);

  const adminPrisma = mapPrisma(reports);
  const adminResult = await listMapReports(adminPrisma, admin, new URLSearchParams());
  assert.deepEqual(adminPrisma.getQuery().where, {
    photo: {
      latitude: { gte: -90, lte: 90 },
      longitude: { gte: -180, lte: 180 },
    },
  });
  assert.equal(adminResult.body.pagination.total, 2);
  assert.deepEqual(adminResult.body.reports.map(({ id }) => id), [ownReportId, otherReportId]);
});

it("returns only map fields and a private authenticated image endpoint URL", async () => {
  const result = await listMapReports(
    mapPrisma([mapReport(ownReportId, {
      severity: "CRITICAL",
      verifiedSeverity: "HIGH",
      ticket: { id: otherReportId, status: "IN_PROGRESS" },
    })]),
    admin,
    new URLSearchParams(),
  );
  const report = result.body.reports[0];
  assert.deepEqual(Object.keys(report).sort(), [
    "confidence",
    "id",
    "imageUrl",
    "latitude",
    "longitude",
    "reviewStatus",
    "severity",
    "ticket",
    "verifiedSeverity",
  ]);
  assert.equal(report.imageUrl, `/api/reports/${ownReportId}/image`);
  assert.equal(report.ticket.status, "IN_PROGRESS");
  assert.equal("filePath" in report, false);
  assert.equal("passwordHash" in report, false);
});

it("filters by effective severity, review status, maintenance status, and combinations", () => {
  const reports = [
    mapReport(ownReportId, {
      severity: "CRITICAL",
      verifiedSeverity: "HIGH",
      reviewStatus: "APPROVED",
      ticket: { id: otherReportId, status: "IN_PROGRESS" },
    }),
    mapReport(otherReportId, { severity: "HIGH", reviewStatus: "PENDING" }),
    mapReport("55555555-5555-4555-8555-555555555555", {
      severity: "HIGH",
      reviewStatus: "APPROVED",
      ticket: { id: ownReportId, status: "RESOLVED" },
    }),
  ];
  assert.deepEqual(filterMapReports(reports, { severity: "HIGH" }).map(({ id }) => id), [
    ownReportId,
    otherReportId,
    "55555555-5555-4555-8555-555555555555",
  ]);
  assert.deepEqual(filterMapReports(reports, { reviewStatus: "PENDING" }).map(({ id }) => id), [
    otherReportId,
  ]);
  assert.deepEqual(filterMapReports(reports, { maintenanceStatus: "NO_TICKET" }).map(({ id }) => id), [
    otherReportId,
  ]);
  assert.deepEqual(filterMapReports(reports, {
    severity: "HIGH",
    reviewStatus: "APPROVED",
    maintenanceStatus: "IN_PROGRESS",
  }).map(({ id }) => id), [ownReportId]);
});

it("excludes invalid coordinates from marker data and summarizes effective severity and ticket state", () => {
  const reports = [
    mapReport(ownReportId, {
      severity: "CRITICAL",
      verifiedSeverity: "HIGH",
      ticket: { id: otherReportId, status: "IN_PROGRESS" },
    }),
    mapReport(otherReportId, { severity: "MEDIUM" }),
    mapReport("55555555-5555-4555-8555-555555555555", { severity: "LOW", latitude: 91 }),
  ];
  assert.equal(hasValidCoordinates(reports[0]), true);
  assert.equal(hasValidCoordinates(reports[2]), false);
  assert.deepEqual(filterMapReports(reports, {}).map(({ id }) => id), [
    ownReportId,
    otherReportId,
  ]);
  assert.deepEqual(summarizeMapReports(reports), {
    totalMapped: 2,
    severity: { LOW: 0, MEDIUM: 1, HIGH: 1, CRITICAL: 0 },
    withoutTicket: 1,
    activeTickets: 1,
  });
});
