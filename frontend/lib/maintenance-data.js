import { isValidUuid } from "./report-data.js";

const TICKET_STATUSES = new Set(["OPEN", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CANCELLED"]);
const TICKET_PRIORITIES = new Set(["LOW", "MEDIUM", "HIGH", "URGENT"]);
const STATUS_TRANSITIONS = {
  OPEN: new Set(["ASSIGNED", "CANCELLED"]),
  ASSIGNED: new Set(["IN_PROGRESS", "CANCELLED"]),
  IN_PROGRESS: new Set(["RESOLVED", "CANCELLED"]),
  RESOLVED: new Set(),
  CANCELLED: new Set(),
};
const MAX_NOTES_LENGTH = 4000;
const MAX_TEAM_DESCRIPTION_LENGTH = 1000;

function isCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function parsePage(params) {
  const pageText = params.get("page") || "1";
  const pageSizeText = params.get("pageSize") || "20";
  if (!/^\d+$/.test(pageText) || !/^\d+$/.test(pageSizeText)) return null;
  const page = Number(pageText);
  const pageSize = Number(pageSizeText);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000) return null;
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) return null;
  return { page, pageSize };
}

export function parseTicketQuery(params, user) {
  const pagination = parsePage(params);
  if (!pagination) return null;

  const status = params.get("status") || "";
  const priority = params.get("priority") || "";
  const teamId = params.get("teamId") || "";
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  if (status && !TICKET_STATUSES.has(status)) return null;
  if (priority && !TICKET_PRIORITIES.has(priority)) return null;
  if (teamId && !isValidUuid(teamId)) return null;
  if ((from && !isCalendarDate(from)) || (to && !isCalendarDate(to))) return null;
  if (from && to && from > to) return null;

  const createdAt = {};
  if (from) createdAt.gte = new Date(`${from}T00:00:00.000Z`);
  if (to) {
    const end = new Date(`${to}T00:00:00.000Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    createdAt.lt = end;
  }
  return {
    ...pagination,
    where: {
      ...(status ? { status } : {}),
      ...(priority ? { priority } : {}),
      ...(teamId ? { assignedTeamId: teamId } : {}),
      ...(Object.keys(createdAt).length > 0 ? { createdAt } : {}),
      ...(user.role === "ADMIN" ? {} : { report: { photo: { uploadedById: user.id } } }),
    },
  };
}

export function parseTicketCreateInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (Object.keys(body).some((key) => !["reportId", "priority", "notes"].includes(key))) return null;
  if (!isValidUuid(body.reportId) || !TICKET_PRIORITIES.has(body.priority)) return null;
  if (body.notes !== undefined && body.notes !== null && typeof body.notes !== "string") return null;
  if (typeof body.notes === "string" && body.notes.length > MAX_NOTES_LENGTH) return null;
  return {
    reportId: body.reportId,
    priority: body.priority,
    notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null,
  };
}

export function parseStatusInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (Object.keys(body).some((key) => !["status", "notes"].includes(key))) return null;
  if (!TICKET_STATUSES.has(body.status)) return null;
  if (body.notes !== undefined && body.notes !== null && typeof body.notes !== "string") return null;
  if (typeof body.notes === "string" && body.notes.length > MAX_NOTES_LENGTH) return null;
  return {
    status: body.status,
    notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null,
    notesProvided: Object.hasOwn(body, "notes"),
  };
}

export function parseAssignmentInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (Object.keys(body).some((key) => !["teamId", "notes"].includes(key))) return null;
  if (!isValidUuid(body.teamId)) return null;
  if (body.notes !== undefined && body.notes !== null && typeof body.notes !== "string") return null;
  if (typeof body.notes === "string" && body.notes.length > MAX_NOTES_LENGTH) return null;
  return {
    teamId: body.teamId,
    notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null,
    notesProvided: Object.hasOwn(body, "notes"),
  };
}

export function parseTicketEditInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (Object.keys(body).length === 0 ||
      Object.keys(body).some((key) => !["priority", "notes"].includes(key))) return null;
  if (Object.hasOwn(body, "priority") && !TICKET_PRIORITIES.has(body.priority)) return null;
  if (Object.hasOwn(body, "notes") && body.notes !== null && typeof body.notes !== "string") return null;
  if (typeof body.notes === "string" && body.notes.length > MAX_NOTES_LENGTH) return null;
  return {
    ...(Object.hasOwn(body, "priority") ? { priority: body.priority } : {}),
    ...(Object.hasOwn(body, "notes")
      ? { notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null }
      : {}),
  };
}

export function parseTeamInput(body, partial = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const allowed = new Set(["teamName", "description", "contactEmail", "contactPhone", "isActive"]);
  const keys = Object.keys(body);
  if (keys.some((key) => !allowed.has(key)) || (partial && keys.length === 0)) return null;
  if (!partial && (typeof body.teamName !== "string" || !body.teamName.trim())) return null;
  if (Object.hasOwn(body, "teamName") &&
      (typeof body.teamName !== "string" || !body.teamName.trim() || body.teamName.trim().length > 120)) return null;
  for (const key of ["description", "contactEmail", "contactPhone"]) {
    if (Object.hasOwn(body, key) && body[key] !== null && typeof body[key] !== "string") return null;
  }
  if (typeof body.description === "string" && body.description.length > MAX_TEAM_DESCRIPTION_LENGTH) return null;
  if (typeof body.contactEmail === "string" &&
      (body.contactEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.contactEmail))) return null;
  if (typeof body.contactPhone === "string" && body.contactPhone.length > 40) return null;
  if (Object.hasOwn(body, "isActive") && typeof body.isActive !== "boolean") return null;
  const data = {};
  if (Object.hasOwn(body, "teamName")) data.teamName = body.teamName.trim();
  for (const key of ["description", "contactEmail", "contactPhone"]) {
    if (Object.hasOwn(body, key)) {
      data[key] = typeof body[key] === "string" && body[key].trim() ? body[key].trim() : null;
    }
  }
  if (Object.hasOwn(body, "isActive")) data.isActive = body.isActive;
  return data;
}

export function ticketTransitionAllowed(from, to) {
  return Boolean(STATUS_TRANSITIONS[from]?.has(to));
}

const TEAM_SELECT = {
  id: true,
  teamName: true,
  description: true,
  contactEmail: true,
  contactPhone: true,
  isActive: true,
};

const REPORT_SELECT = {
  id: true,
  boundingBox: true,
  confidence: true,
  severity: true,
  reviewStatus: true,
  verifiedSeverity: true,
  createdAt: true,
  photo: {
    select: {
      id: true,
      latitude: true,
      longitude: true,
      uploadedAt: true,
      imageWidth: true,
      imageHeight: true,
      uploadedBy: { select: { name: true } },
    },
  },
};

const TICKET_LIST_SELECT = {
  id: true,
  reportId: true,
  assignedTeamId: true,
  priority: true,
  status: true,
  notes: true,
  createdAt: true,
  assignedAt: true,
  resolvedAt: true,
  assignedTeam: { select: TEAM_SELECT },
  createdBy: { select: { id: true, name: true } },
  report: { select: REPORT_SELECT },
};

export async function listTickets(prisma, user, params) {
  const parsed = parseTicketQuery(params, user);
  if (!parsed) return { status: 400, body: { error: "Invalid ticket filters or pagination." } };

  const [tickets, total] = await Promise.all([
    prisma.maintenanceTicket.findMany({
      where: parsed.where,
      select: TICKET_LIST_SELECT,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (parsed.page - 1) * parsed.pageSize,
      take: parsed.pageSize,
    }),
    prisma.maintenanceTicket.count({ where: parsed.where }),
  ]);
  return {
    status: 200,
    body: {
      tickets: tickets.map(serializeTicket),
      pagination: {
        page: parsed.page,
        pageSize: parsed.pageSize,
        total,
        pageCount: Math.ceil(total / parsed.pageSize),
      },
    },
  };
}

export async function getTicket(prisma, user, id) {
  if (!isValidUuid(id)) return null;
  return prisma.maintenanceTicket.findFirst({
    where: {
      id,
      ...(user.role === "ADMIN" ? {} : { report: { photo: { uploadedById: user.id } } }),
    },
    select: {
      ...TICKET_LIST_SELECT,
      assignedBy: { select: { id: true, name: true } },
      updates: {
        select: {
          id: true,
          previousStatus: true,
          newStatus: true,
          previousTeamId: true,
          newTeamId: true,
          previousPriority: true,
          newPriority: true,
          notes: true,
          createdAt: true,
          updatedBy: { select: { id: true, name: true } },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
    },
  }).then((ticket) => ticket ? serializeTicket(ticket) : null);
}

function serializeTicket(ticket) {
  return {
    ...ticket,
    report: {
      ...ticket.report,
      photo: {
        ...ticket.report.photo,
        latitude: ticket.report.photo.latitude === null ? null : Number(ticket.report.photo.latitude),
        longitude: ticket.report.photo.longitude === null ? null : Number(ticket.report.photo.longitude),
      },
    },
  };
}

function isConflict(error) {
  return error?.code === "P2002" || error?.code === "P2034";
}

export async function createTicket(prisma, user, body) {
  if (user.role !== "ADMIN") return { status: 403, body: { error: "Administrator access required." } };
  const input = parseTicketCreateInput(body);
  if (!input) return { status: 400, body: { error: "Invalid ticket details." } };

  try {
    const ticket = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`
        SELECT "id" FROM "PotholeReport" WHERE "id" = ${input.reportId}::uuid FOR UPDATE
      `;
      const report = await transaction.potholeReport.findUnique({
        where: { id: input.reportId },
        select: { id: true, reviewStatus: true },
      });
      if (!report) return { error: "not_found" };
      if (report.reviewStatus !== "APPROVED") return { error: "not_approved" };

      const createdAt = new Date();
      const created = await transaction.maintenanceTicket.create({
        data: {
          reportId: input.reportId,
          createdById: user.id,
          priority: input.priority,
          status: "OPEN",
          notes: input.notes,
          createdAt,
          updates: {
            create: {
              updatedById: user.id,
              newStatus: "OPEN",
              notes: input.notes,
              createdAt,
            },
          },
        },
        select: { id: true, reportId: true, priority: true, status: true, createdAt: true },
      });
      return { ticket: created };
    });
    if (ticket.error === "not_found") return { status: 404, body: { error: "Report not found." } };
    if (ticket.error === "not_approved") {
      return { status: 409, body: { error: "Tickets can only be created from approved reports." } };
    }
    return { status: 201, body: { ticket: ticket.ticket } };
  } catch (error) {
    if (isConflict(error)) return { status: 409, body: { error: "A ticket already exists for this report." } };
    throw error;
  }
}

export async function updateTicketStatus(prisma, user, id, body) {
  if (user.role !== "ADMIN") return { status: 403, body: { error: "Administrator access required." } };
  const input = parseStatusInput(body);
  if (!input) return { status: 400, body: { error: "Invalid ticket status update." } };
  if (!isValidUuid(id)) return { status: 404, body: { error: "Ticket not found." } };

  const result = await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT "id" FROM "MaintenanceTicket" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const current = await transaction.maintenanceTicket.findUnique({
      where: { id },
      select: { id: true, status: true, assignedTeamId: true, notes: true },
    });
    if (!current) return { error: "not_found" };
    if (!ticketTransitionAllowed(current.status, input.status)) return { error: "invalid_transition" };
    if (input.status === "ASSIGNED" && !current.assignedTeamId) return { error: "team_required" };
    if (input.status === "ASSIGNED") {
      await transaction.$queryRaw`
        SELECT "id" FROM "MaintenanceTeam" WHERE "id" = ${current.assignedTeamId}::uuid FOR UPDATE
      `;
      const team = await transaction.maintenanceTeam.findUnique({
        where: { id: current.assignedTeamId },
        select: { isActive: true },
      });
      if (!team?.isActive) return { error: "team_inactive" };
    }

    const updatedAt = new Date();
    const ticket = await transaction.maintenanceTicket.update({
      where: { id },
      data: {
        status: input.status,
        ...(input.notesProvided ? { notes: input.notes } : {}),
        ...(input.status === "ASSIGNED" ? { assignedAt: updatedAt, assignedById: user.id } : {}),
        resolvedAt: input.status === "RESOLVED" ? updatedAt : null,
      },
      select: { id: true, status: true, resolvedAt: true },
    });
    await transaction.ticketUpdate.create({
      data: {
        ticketId: id,
        updatedById: user.id,
        previousStatus: current.status,
        newStatus: input.status,
        notes: input.notes,
        createdAt: updatedAt,
      },
      select: { id: true },
    });
    return { ticket };
  });
  if (result.error === "not_found") return { status: 404, body: { error: "Ticket not found." } };
  if (result.error === "invalid_transition") {
    return { status: 409, body: { error: "That ticket status transition is not allowed." } };
  }
  if (result.error === "team_required") {
    return { status: 409, body: { error: "Assign a maintenance team before setting this ticket to ASSIGNED." } };
  }
  if (result.error === "team_inactive") {
    return { status: 409, body: { error: "Inactive maintenance teams cannot be assigned." } };
  }
  return { status: 200, body: { ticket: result.ticket } };
}

export async function assignTicket(prisma, user, id, body) {
  if (user.role !== "ADMIN") return { status: 403, body: { error: "Administrator access required." } };
  const input = parseAssignmentInput(body);
  if (!input) return { status: 400, body: { error: "Invalid ticket assignment." } };
  if (!isValidUuid(id)) return { status: 404, body: { error: "Ticket not found." } };

  const result = await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT "id" FROM "MaintenanceTicket" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const current = await transaction.maintenanceTicket.findUnique({
      where: { id },
      select: { id: true, status: true, assignedTeamId: true },
    });
    if (!current) return { error: "ticket_not_found" };
    if (current.status === "RESOLVED" || current.status === "CANCELLED") return { error: "terminal" };
    if (current.assignedTeamId === input.teamId) return { error: "unchanged" };

    await transaction.$queryRaw`SELECT "id" FROM "MaintenanceTeam" WHERE "id" = ${input.teamId}::uuid FOR UPDATE`;
    const team = await transaction.maintenanceTeam.findUnique({
      where: { id: input.teamId },
      select: { id: true, isActive: true },
    });
    if (!team) return { error: "team_not_found" };
    if (!team.isActive) return { error: "team_inactive" };

    const updatedAt = new Date();
    const status = current.status === "OPEN" ? "ASSIGNED" : current.status;
    const ticket = await transaction.maintenanceTicket.update({
      where: { id },
      data: {
        assignedTeamId: input.teamId,
        assignedById: user.id,
        assignedAt: updatedAt,
        status,
        ...(input.notesProvided ? { notes: input.notes } : {}),
      },
      select: { id: true, assignedTeamId: true, assignedById: true, assignedAt: true, status: true },
    });
    await transaction.ticketUpdate.create({
      data: {
        ticketId: id,
        updatedById: user.id,
        ...(status !== current.status
          ? { previousStatus: current.status, newStatus: status }
          : {}),
        previousTeamId: current.assignedTeamId,
        newTeamId: input.teamId,
        notes: input.notes,
        createdAt: updatedAt,
      },
      select: { id: true },
    });
    return { ticket };
  });
  if (result.error === "ticket_not_found") return { status: 404, body: { error: "Ticket not found." } };
  if (result.error === "team_not_found") return { status: 404, body: { error: "Maintenance team not found." } };
  if (result.error === "team_inactive") {
    return { status: 409, body: { error: "Inactive maintenance teams cannot be assigned." } };
  }
  if (result.error === "terminal") return { status: 409, body: { error: "Resolved or cancelled tickets cannot be assigned." } };
  if (result.error === "unchanged") return { status: 409, body: { error: "Ticket is already assigned to this team." } };
  return { status: 200, body: { ticket: result.ticket } };
}

export async function editTicket(prisma, user, id, body) {
  if (user.role !== "ADMIN") return { status: 403, body: { error: "Administrator access required." } };
  const input = parseTicketEditInput(body);
  if (!input) return { status: 400, body: { error: "Invalid ticket update." } };
  if (!isValidUuid(id)) return { status: 404, body: { error: "Ticket not found." } };

  const result = await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT "id" FROM "MaintenanceTicket" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const current = await transaction.maintenanceTicket.findUnique({
      where: { id },
      select: { id: true, priority: true, notes: true },
    });
    if (!current) return { error: "not_found" };
    const priorityChanged = Object.hasOwn(input, "priority") && input.priority !== current.priority;
    const notesChanged = Object.hasOwn(input, "notes") && input.notes !== current.notes;
    if (!priorityChanged && !notesChanged) return { error: "unchanged" };

    const updatedAt = new Date();
    const ticket = await transaction.maintenanceTicket.update({
      where: { id },
      data: {
        ...(priorityChanged ? { priority: input.priority } : {}),
        ...(notesChanged ? { notes: input.notes } : {}),
      },
      select: { id: true, priority: true, notes: true },
    });
    await transaction.ticketUpdate.create({
      data: {
        ticketId: id,
        updatedById: user.id,
        ...(priorityChanged
          ? { previousPriority: current.priority, newPriority: input.priority }
          : {}),
        notes: notesChanged ? input.notes : null,
        createdAt: updatedAt,
      },
      select: { id: true },
    });
    return { ticket };
  });
  if (result.error === "not_found") return { status: 404, body: { error: "Ticket not found." } };
  if (result.error === "unchanged") return { status: 409, body: { error: "No ticket changes to save." } };
  return { status: 200, body: { ticket: result.ticket } };
}

export async function listMaintenanceTeams(prisma, params) {
  const active = params.get("active") || "all";
  if (!["all", "true", "false"].includes(active)) {
    return { status: 400, body: { error: "Invalid maintenance team filter." } };
  }
  const teams = await prisma.maintenanceTeam.findMany({
    where: active === "all" ? {} : { isActive: active === "true" },
    select: {
      ...TEAM_SELECT,
      createdAt: true,
      _count: { select: { tickets: true } },
    },
    orderBy: [{ teamName: "asc" }, { id: "asc" }],
  });
  return { status: 200, body: { teams } };
}

export async function saveMaintenanceTeam(prisma, id, body, partial = false) {
  const data = parseTeamInput(body, partial);
  if (!data) return { status: 400, body: { error: "Invalid maintenance team details." } };
  if (partial && !isValidUuid(id)) return { status: 404, body: { error: "Maintenance team not found." } };
  if (partial && Object.keys(data).length === 0) {
    return { status: 400, body: { error: "No maintenance team changes provided." } };
  }

  try {
    const team = partial
      ? await prisma.maintenanceTeam.update({
        where: { id },
        data,
        select: { ...TEAM_SELECT, createdAt: true },
      })
      : await prisma.maintenanceTeam.create({
        data,
        select: { ...TEAM_SELECT, createdAt: true },
      });
    return { status: partial ? 200 : 201, body: { team } };
  } catch (error) {
    if (error?.code === "P2025") return { status: 404, body: { error: "Maintenance team not found." } };
    throw error;
  }
}
