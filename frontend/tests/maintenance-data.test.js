import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assignTicket,
  createTicket,
  editTicket,
  listTickets,
  parseAssignmentInput,
  parseTeamInput,
  parseTicketCreateInput,
  parseTicketQuery,
  ticketTransitionAllowed,
  updateTicketStatus,
} from "../lib/maintenance-data.js";

const admin = { id: "00000000-0000-4000-8000-000000000001", role: "ADMIN" };
const inspector = { id: "00000000-0000-4000-8000-000000000002", role: "INSPECTOR" };
const reportId = "00000000-0000-4000-8000-000000000003";
const ticketId = "00000000-0000-4000-8000-000000000004";
const teamId = "00000000-0000-4000-8000-000000000005";

function transactionPrisma(transaction) {
  return { $transaction: (callback) => callback(transaction) };
}

describe("maintenance ticket validation", () => {
  it("validates ticket creation input and rejects client-supplied actor fields", () => {
    assert.deepEqual(parseTicketCreateInput({
      reportId,
      priority: "HIGH",
      notes: "Patch this location.",
      createdById: inspector.id,
    }), null);
    assert.deepEqual(parseTicketCreateInput({ reportId, priority: "CRITICAL" }), null);
    assert.deepEqual(parseTicketCreateInput({ reportId, priority: "HIGH", notes: "  repair  " }), {
      reportId,
      priority: "HIGH",
      notes: "repair",
    });
  });

  it("accepts only defined lifecycle transitions", () => {
    assert.equal(ticketTransitionAllowed("OPEN", "ASSIGNED"), true);
    assert.equal(ticketTransitionAllowed("IN_PROGRESS", "RESOLVED"), true);
    assert.equal(ticketTransitionAllowed("OPEN", "RESOLVED"), false);
    assert.equal(ticketTransitionAllowed("RESOLVED", "OPEN"), false);
  });

  it("scopes ticket filters to the inspector and validates pagination and dates", () => {
    const parsed = parseTicketQuery(new URLSearchParams(
      `page=2&pageSize=3&status=ASSIGNED&priority=HIGH&teamId=${teamId}&from=2026-11-01&to=2026-11-30`,
    ), inspector);
    assert.equal(parsed.page, 2);
    assert.equal(parsed.pageSize, 3);
    assert.equal(parsed.where.status, "ASSIGNED");
    assert.equal(parsed.where.priority, "HIGH");
    assert.equal(parsed.where.assignedTeamId, teamId);
    assert.equal(parsed.where.report.photo.uploadedById, inspector.id);
    assert.equal(parsed.where.createdAt.gte.toISOString(), "2026-11-01T00:00:00.000Z");
    assert.equal(parsed.where.createdAt.lt.toISOString(), "2026-12-01T00:00:00.000Z");
    assert.equal(parseTicketQuery(new URLSearchParams("page=0"), admin), null);
    assert.equal(parseTicketQuery(new URLSearchParams("from=2026-02-30"), admin), null);
  });

  it("requires a team name and validates team contact information", () => {
    assert.equal(parseTeamInput({ contactEmail: "crew@example.test" }), null);
    assert.equal(parseTeamInput({ teamName: "Road Crew", contactEmail: "not-an-email" }), null);
    assert.deepEqual(parseTeamInput({
      teamName: "  Road Crew ",
      contactEmail: "crew@example.test",
      contactPhone: "555-0100",
    }), {
      teamName: "Road Crew",
      contactEmail: "crew@example.test",
      contactPhone: "555-0100",
    });
  });
});

describe("maintenance ticket operations", () => {
  it("creates a ticket only for an approved report and records the authenticated creator", async () => {
    const created = [];
    const transaction = {
      $queryRaw: async () => [],
      potholeReport: {
        findUnique: async () => ({ id: reportId, reviewStatus: "APPROVED" }),
      },
      maintenanceTicket: {
        create: async ({ data }) => {
          created.push(data);
          return { id: ticketId, reportId, priority: data.priority, status: data.status, createdAt: new Date() };
        },
      },
    };
    const result = await createTicket(transactionPrisma(transaction), admin, {
      reportId,
      priority: "HIGH",
    });
    assert.equal(result.status, 201);
    assert.equal(created[0].createdById, admin.id);
    assert.equal(created[0].status, "OPEN");
    assert.equal(created[0].updates.create.updatedById, admin.id);
    assert.equal(created[0].updates.create.newStatus, "OPEN");
  });

  it("rejects pending and rejected reports and prevents inspectors from creating tickets", async () => {
    for (const reviewStatus of ["PENDING", "REJECTED"]) {
      const transaction = {
        $queryRaw: async () => [],
        potholeReport: {
          findUnique: async () => ({ id: reportId, reviewStatus }),
        },
        maintenanceTicket: { create: async () => assert.fail("ticket must not be created") },
      };
      const result = await createTicket(transactionPrisma(transaction), admin, {
        reportId,
        priority: "LOW",
      });
      assert.equal(result.status, 409);
    }
    assert.equal((await createTicket({}, inspector, { reportId, priority: "LOW" })).status, 403);
    assert.equal((await editTicket({}, inspector, ticketId, { notes: "forbidden" })).status, 403);
  });

  it("returns a conflict when the database unique constraint rejects a concurrent duplicate", async () => {
    const prisma = {
      $transaction: async () => {
        throw Object.assign(new Error("unique conflict"), { code: "P2002" });
      },
    };
    const result = await createTicket(prisma, admin, { reportId, priority: "MEDIUM" });
    assert.equal(result.status, 409);
  });

  it("rejects inactive team assignment without updating the ticket", async () => {
    let updated = false;
    const transaction = {
      $queryRaw: async () => [],
      maintenanceTicket: {
        findUnique: async () => ({ id: ticketId, status: "OPEN", assignedTeamId: null }),
        update: async () => { updated = true; },
      },
      maintenanceTeam: {
        findUnique: async () => ({ id: teamId, isActive: false }),
      },
    };
    const result = await assignTicket(transactionPrisma(transaction), admin, ticketId, { teamId });
    assert.equal(result.status, 409);
    assert.equal(updated, false);
  });

  it("rejects an invalid status transition without changing ticket history", async () => {
    let historyCreated = false;
    const transaction = {
      $queryRaw: async () => [],
      maintenanceTicket: {
        findUnique: async () => ({ id: ticketId, status: "OPEN", assignedTeamId: null, notes: null }),
        update: async () => assert.fail("ticket must not be updated"),
      },
      ticketUpdate: { create: async () => { historyCreated = true; } },
    };
    const result = await updateTicketStatus(transactionPrisma(transaction), admin, ticketId, {
      status: "RESOLVED",
    });
    assert.equal(result.status, 409);
    assert.equal(historyCreated, false);
  });

  it("rejects a status assignment when the currently linked team is inactive", async () => {
    let updated = false;
    const transaction = {
      $queryRaw: async () => [],
      maintenanceTicket: {
        findUnique: async () => ({ id: ticketId, status: "OPEN", assignedTeamId: teamId, notes: null }),
        update: async () => { updated = true; },
      },
      maintenanceTeam: {
        findUnique: async () => ({ id: teamId, isActive: false }),
      },
      ticketUpdate: { create: async () => assert.fail("history must not be written") },
    };
    const result = await updateTicketStatus(transactionPrisma(transaction), admin, ticketId, {
      status: "ASSIGNED",
    });
    assert.equal(result.status, 409);
    assert.equal(updated, false);
  });

  it("records assignment history with the authenticated actor and changed team/status", async () => {
    let history;
    const transaction = {
      $queryRaw: async () => [],
      maintenanceTicket: {
        findUnique: async () => ({ id: ticketId, status: "OPEN", assignedTeamId: null }),
        update: async ({ data }) => ({
          id: ticketId,
          assignedTeamId: data.assignedTeamId,
          assignedById: data.assignedById,
          assignedAt: data.assignedAt,
          status: data.status,
        }),
      },
      maintenanceTeam: {
        findUnique: async () => ({ id: teamId, isActive: true }),
      },
      ticketUpdate: {
        create: async ({ data }) => { history = data; },
      },
    };
    const result = await assignTicket(transactionPrisma(transaction), admin, ticketId, { teamId });
    assert.equal(result.status, 200);
    assert.equal(result.body.ticket.status, "ASSIGNED");
    assert.equal(history.updatedById, admin.id);
    assert.equal(history.previousStatus, "OPEN");
    assert.equal(history.newStatus, "ASSIGNED");
    assert.equal(history.previousTeamId, null);
    assert.equal(history.newTeamId, teamId);
  });

  it("paginates ticket results with all requested filters", async () => {
    let listArgs;
    let countArgs;
    const prisma = {
      maintenanceTicket: {
        findMany: async (args) => { listArgs = args; return []; },
        count: async (args) => { countArgs = args; return 7; },
      },
    };
    const result = await listTickets(prisma, admin, new URLSearchParams(
      `page=2&pageSize=3&status=OPEN&priority=URGENT&teamId=${teamId}&from=2026-11-01&to=2026-11-30`,
    ));
    assert.equal(result.body.pagination.total, 7);
    assert.equal(result.body.pagination.pageCount, 3);
    assert.equal(listArgs.skip, 3);
    assert.equal(listArgs.take, 3);
    assert.equal(listArgs.where.status, "OPEN");
    assert.equal(listArgs.where.priority, "URGENT");
    assert.equal(listArgs.where.assignedTeamId, teamId);
    assert.deepEqual(countArgs.where, listArgs.where);
  });
});
