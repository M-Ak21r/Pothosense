import assert from "node:assert/strict";
import { it } from "node:test";
import {
  getReport,
  listReports,
  parseReportQuery,
  parseReviewInput,
  reviewReport,
} from "../lib/report-data.js";

const inspector = { id: "11111111-1111-4111-8111-111111111111", role: "INSPECTOR" };
const admin = { id: "22222222-2222-4222-8222-222222222222", role: "ADMIN" };
const reportId = "33333333-3333-4333-8333-333333333333";

function summaryPrisma() {
  return {
    potholeReport: {
      count: async ({ where }) => where.reviewStatus === "PENDING" ? 3 :
        where.reviewStatus === "APPROVED" ? 2 :
          where.reviewStatus === "REJECTED" ? 1 : 6,
    },
  };
}

it("parses report filters including inclusive upload dates and rejects invalid values", () => {
  const parsed = parseReportQuery(new URLSearchParams(
    "page=2&pageSize=10&severity=CRITICAL&reviewStatus=PENDING&processingStatus=COMPLETED&from=2026-11-01&to=2026-11-29",
  ));
  assert.equal(parsed.page, 2);
  assert.equal(parsed.pageSize, 10);
  assert.equal(parsed.whereFilters.severity, "CRITICAL");
  assert.equal(parsed.whereFilters.reviewStatus, "PENDING");
  assert.equal(parsed.whereFilters.photo.processingStatus, "COMPLETED");
  assert.equal(parsed.whereFilters.photo.uploadedAt.gte.toISOString(), "2026-11-01T00:00:00.000Z");
  assert.equal(parsed.whereFilters.photo.uploadedAt.lt.toISOString(), "2026-11-30T00:00:00.000Z");
  assert.equal(parseReportQuery(new URLSearchParams("page=0")), null);
  assert.equal(parseReportQuery(new URLSearchParams("severity=URGENT")), null);
  assert.equal(parseReportQuery(new URLSearchParams("from=2026-02-30")), null);
});

it("limits inspector results to their own reports and applies server-side pagination and filters", async () => {
  let query;
  const prisma = {
    ...summaryPrisma(),
    potholeReport: {
      ...summaryPrisma().potholeReport,
      findMany: async (args) => {
        query = args;
        return [];
      },
    },
  };
  const result = await listReports(
    prisma,
    inspector,
    new URLSearchParams("page=3&pageSize=10&severity=LOW&processingStatus=FAILED"),
  );
  assert.equal(query.skip, 20);
  assert.equal(query.take, 10);
  assert.equal(query.where.severity, "LOW");
  assert.deepEqual(query.where.photo, {
    uploadedById: inspector.id,
    processingStatus: "FAILED",
  });
  assert.equal(result.body.pagination.total, 6);
  assert.equal(result.body.summary.pendingReviews, 3);
});

it("lets admins query across owners and matches a report ID exactly", async () => {
  let query;
  const prisma = {
    ...summaryPrisma(),
    potholeReport: {
      ...summaryPrisma().potholeReport,
      findMany: async (args) => {
        query = args;
        return [];
      },
    },
  };
  await listReports(prisma, admin, new URLSearchParams(`search=${reportId}`));
  assert.deepEqual(query.where, { id: reportId });
});

it("hides another inspector's report detail", async () => {
  let query;
  const prisma = {
    potholeReport: {
      findFirst: async (args) => {
        query = args;
        return null;
      },
    },
  };
  assert.equal(await getReport(prisma, inspector, reportId), null);
  assert.deepEqual(query.where, {
    id: reportId,
    photo: { uploadedById: inspector.id },
  });
});

it("validates approve/reject decisions and only allows severity on an approved detection", () => {
  assert.deepEqual(parseReviewInput({
    reviewStatus: "APPROVED",
    verifiedSeverity: "MEDIUM",
    notes: "  Confirmed from the image.  ",
    reviewerId: "untrusted-client-id",
  }), {
    reviewStatus: "APPROVED",
    verifiedSeverity: "MEDIUM",
    notes: "Confirmed from the image.",
  });
  assert.equal(parseReviewInput({ reviewStatus: "APPROVED" }), null);
  assert.equal(parseReviewInput({ reviewStatus: "PENDING" }), null);
  assert.equal(parseReviewInput({ reviewStatus: "APPROVED", verifiedSeverity: "URGENT" }), null);
  assert.equal(parseReviewInput({ reviewStatus: "REJECTED", verifiedSeverity: "LOW" }), null);
  assert.equal(parseReviewInput({ reviewStatus: "REJECTED", notes: "x".repeat(4001) }), null);
});

it("records each review with session identity and does not change AI severity or confidence", async () => {
  const state = {
    id: reportId,
    severity: "CRITICAL",
    confidence: 0.94,
    reviewStatus: "PENDING",
    verifiedSeverity: null,
    reviewedById: null,
    reviewedAt: null,
    reviewNotes: null,
  };
  const history = [];
  const transaction = {
    potholeReport: {
      update: async ({ where, data }) => {
        assert.equal(where.id, reportId);
        Object.assign(state, data);
        return state;
      },
    },
    potholeReviewHistory: {
      create: async ({ data }) => history.push(data),
    },
  };
  const prisma = {
    potholeReport: { findUnique: async () => ({ id: reportId }) },
    $transaction: async (callback) => callback(transaction),
  };

  const approved = await reviewReport(prisma, admin, reportId, {
    reviewStatus: "APPROVED",
    verifiedSeverity: "MEDIUM",
    notes: "Severity corrected.",
    reviewerId: inspector.id,
  });
  const rejected = await reviewReport(prisma, admin, reportId, {
    reviewStatus: "REJECTED",
    notes: "False positive.",
  });

  assert.equal(approved.status, 200);
  assert.equal(state.severity, "CRITICAL");
  assert.equal(state.confidence, 0.94);
  assert.equal(state.reviewStatus, "REJECTED");
  assert.equal(state.verifiedSeverity, null);
  assert.equal(state.reviewedById, admin.id);
  assert.equal(history.length, 2);
  assert.equal(history[0].reviewerId, admin.id);
  assert.equal(history[0].verifiedSeverity, "MEDIUM");
  assert.equal(history[1].reviewStatus, "REJECTED");
  assert.equal(history[1].notes, "False positive.");
});

it("rejects inspector review attempts and does not write history", async () => {
  let transactionCalled = false;
  const result = await reviewReport({
    $transaction: async () => { transactionCalled = true; },
  }, inspector, reportId, {
    reviewStatus: "APPROVED",
    verifiedSeverity: "LOW",
  });
  assert.equal(result.status, 403);
  assert.equal(transactionCalled, false);
});
