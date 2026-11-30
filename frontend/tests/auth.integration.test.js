import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../lib/password.js";
const enabled = Boolean(process.env.AUTH_TEST_BASE_URL);
const baseUrl = process.env.AUTH_TEST_BASE_URL ?? "http://127.0.0.1:3000";
const appOrigin = new URL(baseUrl).origin;
const password = "Integration-test-password-2026";
const prisma = new PrismaClient();
const fixtureId = randomUUID();
const accounts = {
    admin: {
        name: "Integration Admin One",
        email: `admin-one-${fixtureId}@example.test`,
        role: "ADMIN",
    },
    secondAdmin: {
        name: "Integration Admin Two",
        email: `admin-two-${fixtureId}@example.test`,
        role: "ADMIN",
    },
    inspector: {
        name: "Integration Inspector",
        email: `inspector-${fixtureId}@example.test`,
        role: "INSPECTOR",
    },
    secondInspector: {
        name: "Second Integration Inspector",
        email: `inspector-two-${fixtureId}@example.test`,
        role: "INSPECTOR",
    },
    inactive: {
        name: "Inactive Integration Inspector",
        email: `inactive-${fixtureId}@example.test`,
        role: "INSPECTOR",
        isActive: false,
    },
};
const fixtureIds = [];
const reportIds = [];
const photoIds = [];
const ticketIds = [];
const teamIds = [];
const reportFixtures = {};
let adminCookie = "";
let inspectorCookie = "";
let secondInspectorCookie = "";
let loginIpCounter = 0;
function request(path, options = {}) {
    const { cookie, origin = appOrigin, testIp, ...init } = options;
    const headers = new Headers(init.headers);
    if (cookie)
        headers.set("cookie", cookie);
    if (origin)
        headers.set("origin", origin);
    if (testIp)
        headers.set("x-forwarded-for", testIp);
    return fetch(new URL(path, baseUrl), { ...init, headers, redirect: "manual" });
}
function cookieFrom(response) {
    const header = response.headers.get("set-cookie");
    if (!header?.startsWith("pothosense_session=")) {
        throw new Error("Login must set the session cookie.");
    }
    return header.split(";", 1)[0];
}
async function login(email, submittedPassword = password) {
    loginIpCounter += 1;
    return request("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password: submittedPassword }),
        testIp: `192.0.2.${loginIpCounter}`,
    });
}
describe("authentication API integration", { skip: !enabled }, () => {
    before(async () => {
        if (!process.env.DATABASE_URL) {
            throw new Error("DATABASE_URL is required when AUTH_TEST_BASE_URL is set.");
        }
        const existingAdminCount = await prisma.user.count({
            where: { role: "ADMIN", isActive: true },
        });
        if (existingAdminCount !== 0) {
            throw new Error("Use an isolated test database with no active admin accounts.");
        }
        const passwordHash = await hashPassword(password);
        for (const account of Object.values(accounts)) {
            const user = await prisma.user.create({
                data: { ...account, passwordHash },
                select: { id: true },
            });
            fixtureIds.push(user.id);
        }
        const [inspectorId, secondInspectorId] = await Promise.all([
            prisma.user.findUniqueOrThrow({
                where: { email: accounts.inspector.email },
                select: { id: true },
            }).then(({ id }) => id),
            prisma.user.findUniqueOrThrow({
                where: { email: accounts.secondInspector.email },
                select: { id: true },
            }).then(({ id }) => id),
        ]);
        const [ownedPhoto, otherPhoto, noGpsPhoto] = await Promise.all([
            prisma.photo.create({
                data: {
                    uploadedById: inspectorId,
                    filePath: `/private/test-${fixtureId}-owned.jpg`,
                    processingStatus: "COMPLETED",
                    imageWidth: 1000,
                    imageHeight: 800,
                    latitude: 43.6532,
                    longitude: -79.3832,
                },
                select: { id: true },
            }),
            prisma.photo.create({
                data: {
                    uploadedById: secondInspectorId,
                    filePath: `/private/test-${fixtureId}-other.jpg`,
                    processingStatus: "COMPLETED",
                    imageWidth: 1000,
                    imageHeight: 800,
                    latitude: 45.4215,
                    longitude: -75.6972,
                },
                select: { id: true },
            }),
            prisma.photo.create({
                data: {
                    uploadedById: inspectorId,
                    filePath: `/private/test-${fixtureId}-no-gps.jpg`,
                    processingStatus: "COMPLETED",
                    imageWidth: 1000,
                    imageHeight: 800,
                },
                select: { id: true },
            }),
        ]);
        photoIds.push(ownedPhoto.id, otherPhoto.id, noGpsPhoto.id);
        const [ownedReport, otherReport, noGpsReport] = await Promise.all([
            prisma.potholeReport.create({
                data: {
                    photoId: ownedPhoto.id,
                    boundingBox: { x_min: 10, y_min: 10, x_max: 100, y_max: 100 },
                    confidence: 0.91,
                    severity: "LOW",
                },
                select: { id: true },
            }),
            prisma.potholeReport.create({
                data: {
                    photoId: otherPhoto.id,
                    boundingBox: { x_min: 120, y_min: 80, x_max: 300, y_max: 260 },
                    confidence: 0.82,
                    severity: "CRITICAL",
                },
                select: { id: true },
            }),
            prisma.potholeReport.create({
                data: {
                    photoId: noGpsPhoto.id,
                    boundingBox: { x_min: 200, y_min: 100, x_max: 350, y_max: 250 },
                    confidence: 0.73,
                    severity: "CRITICAL",
                },
                select: { id: true },
            }),
        ]);
        reportIds.push(ownedReport.id, otherReport.id, noGpsReport.id);
        reportFixtures.ownedReportId = ownedReport.id;
        reportFixtures.otherReportId = otherReport.id;
        reportFixtures.noGpsReportId = noGpsReport.id;
    });
    after(async () => {
        if (ticketIds.length > 0) {
            await prisma.ticketUpdate.deleteMany({ where: { ticketId: { in: ticketIds } } });
            await prisma.maintenanceTicket.deleteMany({ where: { id: { in: ticketIds } } });
        }
        if (teamIds.length > 0) {
            await prisma.maintenanceTeam.deleteMany({ where: { id: { in: teamIds } } });
        }
        if (reportIds.length > 0) {
            await prisma.potholeReviewHistory.deleteMany({
                where: { reportId: { in: reportIds } },
            });
            await prisma.potholeReport.deleteMany({ where: { id: { in: reportIds } } });
        }
        if (photoIds.length > 0) {
            await prisma.photo.deleteMany({ where: { id: { in: photoIds } } });
        }
        if (fixtureIds.length > 0) {
            await prisma.session.deleteMany({ where: { userId: { in: fixtureIds } } });
            await prisma.user.deleteMany({ where: { id: { in: fixtureIds } } });
        }
        await prisma.$disconnect();
    });
    it("allows an administrator to log in", async () => {
        const response = await login(accounts.admin.email);
        assert.equal(response.status, 200);
        adminCookie = cookieFrom(response);
    });
    it("allows an inspector to log in", async () => {
        const response = await login(accounts.inspector.email);
        assert.equal(response.status, 200);
        inspectorCookie = cookieFrom(response);
    });
    it("allows a second inspector to log in", async () => {
        const response = await login(accounts.secondInspector.email);
        assert.equal(response.status, 200);
        secondInspectorCookie = cookieFrom(response);
    });
    it("authenticates map access, scopes inspectors, excludes missing GPS, and returns no private fields", async () => {
        assert.equal((await request("/api/map")).status, 401);
        const [adminResponse, inspectorResponse] = await Promise.all([
            request("/api/map?pageSize=1", { cookie: adminCookie }),
            request("/api/map", { cookie: inspectorCookie }),
        ]);
        assert.equal(adminResponse.status, 200);
        assert.equal(inspectorResponse.status, 200);
        const adminPage = await adminResponse.json();
        const inspectorData = await inspectorResponse.json();
        assert.equal(adminPage.pagination.total, 2);
        assert.equal(adminPage.pagination.pageCount, 2);
        assert.equal(adminPage.reports.length, 1);
        assert.deepEqual(inspectorData.reports.map(({ id }) => id), [reportFixtures.ownedReportId]);
        assert.deepEqual(Object.keys(inspectorData.reports[0]).sort(), [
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
        assert.equal(inspectorData.reports[0].latitude, 43.6532);
        assert.equal(inspectorData.reports[0].longitude, -79.3832);
        assert.equal(inspectorData.reports[0].imageUrl, `/api/reports/${reportFixtures.ownedReportId}/image`);
        assert.equal(JSON.stringify(inspectorData).includes("/private/"), false);
        assert.equal(JSON.stringify(inspectorData).includes("passwordHash"), false);
        assert.equal((await request("/api/map?pageSize=501", { cookie: adminCookie })).status, 400);
    });
    it("rejects invalid credentials without disclosing whether an account exists", async () => {
        const knownAccount = await login(accounts.admin.email, "incorrect-password-2026");
        const missingAccount = await login(`missing-${fixtureId}@example.test`, "incorrect-password-2026");
        assert.equal(knownAccount.status, 401);
        assert.equal(missingAccount.status, 401);
        assert.deepEqual(await knownAccount.json(), await missingAccount.json());
    });
    it("rejects inactive accounts with the same generic login failure", async () => {
        const response = await login(accounts.inactive.email);
        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), { error: "Email or password is incorrect." });
    });
    it("rejects missing and cross-origin Origin headers on mutations", async () => {
        const inspector = await prisma.user.findUniqueOrThrow({
            where: { email: accounts.inspector.email },
            select: { id: true },
        });
        const mutations = [
            {
                path: "/api/auth/login",
                method: "POST",
                body: { email: accounts.admin.email, password },
            },
            { path: "/api/auth/logout", method: "POST" },
            { path: "/api/admin/users", method: "POST", cookie: adminCookie, body: {} },
            {
                path: `/api/admin/users/${inspector.id}`,
                method: "PATCH",
                cookie: adminCookie,
                body: { isActive: false },
            },
        ];
        for (const mutation of mutations) {
            for (const origin of [null, "https://attacker.example.test"]) {
                const response = await request(mutation.path, {
                    method: mutation.method,
                    cookie: mutation.cookie,
                    headers: mutation.body ? { "content-type": "application/json" } : undefined,
                    body: mutation.body ? JSON.stringify(mutation.body) : undefined,
                    origin,
                });
                assert.equal(response.status, 403, `${mutation.method} ${mutation.path} must reject ${origin}`);
            }
        }
    });
    it("rejects unauthenticated API access and denies inspectors admin APIs", async () => {
        assert.equal((await request("/api/admin/users")).status, 401);
        assert.equal((await request("/api/admin/users", { cookie: inspectorCookie })).status, 403);
    });
    it("allows administrators but denies inspectors access to the maintenance-team directory", async () => {
        const createdResponse = await request("/api/maintenance/teams", {
            method: "POST",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                teamName: `Directory test crew ${fixtureId}`,
                contactEmail: "directory-crew@example.test",
            }),
        });
        assert.equal(createdResponse.status, 201);
        const { team } = await createdResponse.json();
        teamIds.push(team.id);

        const [adminDirectory, inspectorDirectory] = await Promise.all([
            request("/api/maintenance/teams", { cookie: adminCookie }),
            request("/api/maintenance/teams", { cookie: inspectorCookie }),
        ]);
        assert.equal(adminDirectory.status, 200);
        assert.ok((await adminDirectory.json()).teams.some(({ id }) => id === team.id));
        assert.equal(inspectorDirectory.status, 403);
    });
    it("scopes report search to the inspector owner and lets admins see all reports", async () => {
        assert.equal((await request("/api/reports")).status, 401);
        const owned = await request(`/api/reports?search=${reportFixtures.ownedReportId}`, {
            cookie: inspectorCookie,
        });
        const other = await request(`/api/reports?search=${reportFixtures.otherReportId}`, {
            cookie: inspectorCookie,
        });
        const adminOwned = await request(`/api/reports?search=${reportFixtures.ownedReportId}`, {
            cookie: adminCookie,
        });
        const adminOther = await request(`/api/reports?search=${reportFixtures.otherReportId}`, {
            cookie: adminCookie,
        });
        assert.equal(owned.status, 200);
        assert.equal((await owned.json()).reports.length, 1);
        assert.equal((await other.json()).reports.length, 0);
        assert.equal((await adminOwned.json()).reports.length, 1);
        assert.equal((await adminOther.json()).reports.length, 1);
    });
    it("paginates and filters report results, and hides non-owned report details", async () => {
        const filtered = await request("/api/reports?page=1&pageSize=1&severity=LOW", {
            cookie: adminCookie,
        });
        const body = await filtered.json();
        assert.equal(filtered.status, 200);
        assert.equal(body.pagination.pageSize, 1);
        assert.equal(body.pagination.total, 1);
        assert.equal(body.reports[0].severity, "LOW");
        const hidden = await request(`/api/reports/${reportFixtures.otherReportId}`, {
            cookie: inspectorCookie,
        });
        assert.equal(hidden.status, 404);
    });
    it("filters by AI or verified severity without exposing another inspector's reports", async () => {
        await prisma.potholeReport.update({
            where: { id: reportFixtures.ownedReportId },
            data: { severity: "CRITICAL", verifiedSeverity: "MEDIUM" },
        });
        await prisma.potholeReport.update({
            where: { id: reportFixtures.otherReportId },
            data: { severity: "MEDIUM" },
        });
        const unmatched = await prisma.potholeReport.create({
            data: {
                photoId: photoIds[0],
                boundingBox: { x_min: 400, y_min: 300, x_max: 500, y_max: 400 },
                confidence: 0.75,
                severity: "CRITICAL",
                verifiedSeverity: "LOW",
            },
            select: { id: true },
        });
        reportIds.push(unmatched.id);

        const adminResults = await request("/api/reports?severity=MEDIUM", {
            cookie: adminCookie,
        });
        const inspectorResults = await request("/api/reports?severity=MEDIUM", {
            cookie: inspectorCookie,
        });
        assert.deepEqual(
            (await adminResults.json()).reports.map(({ id }) => id).sort(),
            [reportFixtures.ownedReportId, reportFixtures.otherReportId].sort(),
        );
        assert.deepEqual(
            (await inspectorResults.json()).reports.map(({ id }) => id),
            [reportFixtures.ownedReportId],
        );
    });
    it("allows administrators to review detections without changing AI output and records history", async () => {
        const invalidSeverity = await request(`/api/reports/${reportFixtures.ownedReportId}/review`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ reviewStatus: "APPROVED", verifiedSeverity: "URGENT" }),
        });
        const invalidStatus = await request(`/api/reports/${reportFixtures.ownedReportId}/review`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ reviewStatus: "PENDING" }),
        });
        assert.equal(invalidSeverity.status, 400);
        assert.equal(invalidStatus.status, 400);

        const inspectorReview = await request(`/api/reports/${reportFixtures.ownedReportId}/review`, {
            method: "PATCH",
            cookie: inspectorCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ reviewStatus: "APPROVED", verifiedSeverity: "MEDIUM" }),
        });
        assert.equal(inspectorReview.status, 403);

        const review = await request(`/api/reports/${reportFixtures.ownedReportId}/review`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                reviewStatus: "APPROVED",
                verifiedSeverity: "MEDIUM",
                notes: "Verified during integration test.",
                reviewerId: reportFixtures.otherReportId,
            }),
        });
        assert.equal(review.status, 200);
        const admin = await prisma.user.findUniqueOrThrow({
            where: { email: accounts.admin.email },
            select: { id: true },
        });
        const saved = await prisma.potholeReport.findUniqueOrThrow({
            where: { id: reportFixtures.ownedReportId },
            include: { reviewHistory: true },
        });
        assert.equal(saved.severity, "CRITICAL");
        assert.equal(saved.confidence, 0.91);
        assert.equal(saved.verifiedSeverity, "MEDIUM");
        assert.equal(saved.reviewedById, admin.id);
        assert.equal(saved.reviewHistory.length, 1);
        assert.equal(saved.reviewHistory[0].reviewerId, admin.id);
    });
    it("creates tickets only from approved reports and records the authenticated administrator", async () => {
        const [pendingReport, rejectedReport, concurrentReport] = await Promise.all([
            prisma.potholeReport.create({
                data: {
                    photoId: photoIds[0],
                    boundingBox: { x_min: 40, y_min: 50, x_max: 140, y_max: 160 },
                    confidence: 0.77,
                    severity: "MEDIUM",
                },
                select: { id: true },
            }),
            prisma.potholeReport.create({
                data: {
                    photoId: photoIds[0],
                    boundingBox: { x_min: 160, y_min: 170, x_max: 260, y_max: 280 },
                    confidence: 0.72,
                    severity: "LOW",
                },
                select: { id: true },
            }),
            prisma.potholeReport.create({
                data: {
                    photoId: photoIds[0],
                    boundingBox: { x_min: 300, y_min: 310, x_max: 420, y_max: 430 },
                    confidence: 0.88,
                    severity: "MEDIUM",
                },
                select: { id: true },
            }),
        ]);
        reportIds.push(pendingReport.id, rejectedReport.id, concurrentReport.id);
        reportFixtures.pendingReportId = pendingReport.id;
        reportFixtures.rejectedReportId = rejectedReport.id;
        reportFixtures.concurrentReportId = concurrentReport.id;

        const admin = await prisma.user.findUniqueOrThrow({
            where: { email: accounts.admin.email },
            select: { id: true },
        });
        const spoofedActor = await request("/api/maintenance/tickets", {
            method: "POST",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                reportId: reportFixtures.ownedReportId,
                priority: "HIGH",
                createdById: fixtureId,
            }),
        });
        assert.equal(spoofedActor.status, 400);

        const createdResponse = await request("/api/maintenance/tickets", {
            method: "POST",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                reportId: reportFixtures.ownedReportId,
                priority: "HIGH",
                notes: "Schedule a repair crew.",
            }),
        });
        assert.equal(createdResponse.status, 201);
        const created = await createdResponse.json();
        ticketIds.push(created.ticket.id);
        const savedTicket = await prisma.maintenanceTicket.findUniqueOrThrow({
            where: { id: created.ticket.id },
            include: { updates: true, report: true },
        });
        assert.equal(savedTicket.createdById, admin.id);
        assert.equal(savedTicket.status, "OPEN");
        assert.equal(savedTicket.report.severity, "CRITICAL");
        assert.equal(savedTicket.report.confidence, 0.91);
        assert.equal(savedTicket.report.verifiedSeverity, "MEDIUM");
        assert.equal(savedTicket.updates.length, 1);
        assert.equal(savedTicket.updates[0].updatedById, admin.id);
        assert.equal(savedTicket.updates[0].newStatus, "OPEN");

        const rejectedReview = await request(`/api/reports/${reportFixtures.rejectedReportId}/review`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ reviewStatus: "REJECTED", notes: "Not a pothole." }),
        });
        assert.equal(rejectedReview.status, 200);
        for (const id of [reportFixtures.pendingReportId, reportFixtures.rejectedReportId]) {
            const response = await request("/api/maintenance/tickets", {
                method: "POST",
                cookie: adminCookie,
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ reportId: id, priority: "LOW" }),
            });
            assert.equal(response.status, 409);
        }

        const duplicates = await Promise.all([1, 2].map(() => request("/api/maintenance/tickets", {
            method: "POST",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ reportId: reportFixtures.ownedReportId, priority: "HIGH" }),
        })));
        assert.deepEqual(duplicates.map(({ status }) => status), [409, 409]);
    });
    it("prevents concurrent duplicate creation with the database unique constraint", async () => {
        const approval = await request(`/api/reports/${reportFixtures.concurrentReportId}/review`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ reviewStatus: "APPROVED", verifiedSeverity: "MEDIUM" }),
        });
        assert.equal(approval.status, 200);
        const responses = await Promise.all([1, 2].map(() => request("/api/maintenance/tickets", {
            method: "POST",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ reportId: reportFixtures.concurrentReportId, priority: "MEDIUM" }),
        })));
        assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 409]);
        const successful = await responses.find(({ status }) => status === 201).json();
        ticketIds.push(successful.ticket.id);
    });
    it("lets inspectors view only their own tickets and prevents every ticket mutation", async () => {
        const forbiddenCreate = await request("/api/maintenance/tickets", {
            method: "POST",
            cookie: inspectorCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ reportId: reportFixtures.ownedReportId, priority: "LOW" }),
        });
        assert.equal(forbiddenCreate.status, 403);
        const ownedTicketId = ticketIds[0];
        for (const pathAndBody of [
            [`/api/maintenance/tickets/${ownedTicketId}`, { notes: "Inspector edit" }],
            [`/api/maintenance/tickets/${ownedTicketId}/status`, { status: "CANCELLED" }],
            [`/api/maintenance/tickets/${ownedTicketId}/assignment`, {
                teamId: "00000000-0000-4000-8000-000000000001",
            }],
        ]) {
            const response = await request(pathAndBody[0], {
                method: "PATCH",
                cookie: inspectorCookie,
                headers: { "content-type": "application/json" },
                body: JSON.stringify(pathAndBody[1]),
            });
            assert.equal(response.status, 403);
        }

        const otherApproval = await request(`/api/reports/${reportFixtures.otherReportId}/review`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ reviewStatus: "APPROVED", verifiedSeverity: "CRITICAL" }),
        });
        assert.equal(otherApproval.status, 200);
        const otherTicketResponse = await request("/api/maintenance/tickets", {
            method: "POST",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ reportId: reportFixtures.otherReportId, priority: "LOW" }),
        });
        assert.equal(otherTicketResponse.status, 201);
        const otherTicket = await otherTicketResponse.json();
        ticketIds.push(otherTicket.ticket.id);

        assert.equal((await request(`/api/maintenance/tickets/${ownedTicketId}`, {
            cookie: inspectorCookie,
        })).status, 200);
        assert.equal((await request(`/api/maintenance/tickets/${otherTicket.ticket.id}`, {
            cookie: inspectorCookie,
        })).status, 404);
        const ownList = await request("/api/maintenance/tickets", { cookie: inspectorCookie });
        const listed = await ownList.json();
        assert.equal(ownList.status, 200);
        assert.ok(listed.tickets.some(({ id }) => id === ownedTicketId));
        assert.ok(!listed.tickets.some(({ id }) => id === otherTicket.ticket.id));
    });
    it("requires active teams, enforces status transitions, and records assignment/status history", async () => {
        const teamResponse = await request("/api/maintenance/teams", {
            method: "POST",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                teamName: `Road crew ${fixtureId}`,
                description: "Municipal patching team",
                contactEmail: "crew@example.test",
                contactPhone: "555-0100",
            }),
        });
        assert.equal(teamResponse.status, 201);
        const { team } = await teamResponse.json();
        teamIds.push(team.id);
        const teamEdit = await request(`/api/maintenance/teams/${team.id}`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                teamName: `Updated road crew ${fixtureId}`,
                description: "Updated patching crew details",
            }),
        });
        assert.equal(teamEdit.status, 200);
        const editedTeam = (await teamEdit.json()).team;
        assert.equal(editedTeam.description, "Updated patching crew details");
        const inactive = await request(`/api/maintenance/teams/${team.id}`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ isActive: false }),
        });
        assert.equal(inactive.status, 200);

        const ticketId = ticketIds[0];
        const inactiveAssignment = await request(`/api/maintenance/tickets/${ticketId}/assignment`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ teamId: team.id }),
        });
        assert.equal(inactiveAssignment.status, 409);
        const invalidTransition = await request(`/api/maintenance/tickets/${ticketId}/status`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ status: "RESOLVED" }),
        });
        assert.equal(invalidTransition.status, 409);

        const activated = await request(`/api/maintenance/teams/${team.id}`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ isActive: true }),
        });
        assert.equal(activated.status, 200);
        const assignment = await request(`/api/maintenance/tickets/${ticketId}/assignment`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                teamId: team.id,
                assignedById: "00000000-0000-4000-8000-000000000002",
            }),
        });
        assert.equal(assignment.status, 400);
        const assigned = await request(`/api/maintenance/tickets/${ticketId}/assignment`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ teamId: team.id, notes: "Assigned to municipal crew." }),
        });
        assert.equal(assigned.status, 200);
        const inspectorTicket = await request(`/api/maintenance/tickets/${ticketId}`, {
            cookie: inspectorCookie,
        });
        assert.equal(inspectorTicket.status, 200);
        assert.equal((await inspectorTicket.json()).ticket.assignedTeam.teamName, editedTeam.teamName);
        const ticketEdit = await request(`/api/maintenance/tickets/${ticketId}`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ priority: "URGENT", notes: "Start work this week." }),
        });
        assert.equal(ticketEdit.status, 200);
        const inProgress = await request(`/api/maintenance/tickets/${ticketId}/status`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ status: "IN_PROGRESS" }),
        });
        assert.equal(inProgress.status, 200);
        const resolved = await request(`/api/maintenance/tickets/${ticketId}/status`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ status: "RESOLVED" }),
        });
        assert.equal(resolved.status, 200);

        const admin = await prisma.user.findUniqueOrThrow({
            where: { email: accounts.admin.email },
            select: { id: true },
        });
        const saved = await prisma.maintenanceTicket.findUniqueOrThrow({
            where: { id: ticketId },
            include: { updates: { orderBy: { createdAt: "asc" } } },
        });
        assert.equal(saved.assignedTeamId, team.id);
        assert.equal(saved.assignedById, admin.id);
        assert.ok(saved.assignedAt);
        assert.equal(saved.status, "RESOLVED");
        assert.ok(saved.updates.some((entry) =>
            entry.updatedById === admin.id &&
            entry.previousTeamId === null &&
            entry.newTeamId === team.id &&
            entry.previousStatus === "OPEN" &&
            entry.newStatus === "ASSIGNED",
        ));
        assert.ok(saved.updates.some((entry) =>
            entry.updatedById === admin.id &&
            entry.previousPriority === "HIGH" &&
            entry.newPriority === "URGENT" &&
            entry.notes === "Start work this week.",
        ));
        assert.ok(saved.updates.some((entry) =>
            entry.updatedById === admin.id &&
            entry.previousStatus === "ASSIGNED" &&
            entry.newStatus === "IN_PROGRESS",
        ));
        assert.ok(saved.updates.some((entry) =>
            entry.updatedById === admin.id &&
            entry.previousStatus === "IN_PROGRESS" &&
            entry.newStatus === "RESOLVED",
        ));
    });
    it("filters and paginates ticket lists by status, priority, and date range", async () => {
        const day = new Date().toISOString().slice(0, 10);
        const firstPage = await request(`/api/maintenance/tickets?status=OPEN&from=${day}&to=${day}&page=1&pageSize=1`, {
            cookie: adminCookie,
        });
        const secondPage = await request(`/api/maintenance/tickets?status=OPEN&from=${day}&to=${day}&page=2&pageSize=1`, {
            cookie: adminCookie,
        });
        const first = await firstPage.json();
        const second = await secondPage.json();
        assert.equal(firstPage.status, 200);
        assert.equal(secondPage.status, 200);
        assert.equal(first.pagination.total, 2);
        assert.equal(first.pagination.pageCount, 2);
        assert.equal(first.tickets.length, 1);
        assert.equal(second.tickets.length, 1);
        assert.notEqual(first.tickets[0].id, second.tickets[0].id);
        const filtered = await request(`/api/maintenance/tickets?priority=MEDIUM&status=OPEN&from=${day}&to=${day}`, {
            cookie: adminCookie,
        });
        assert.equal((await filtered.json()).pagination.total, 1);
    });
    it("invalidates an inspector's active session after deactivation", async () => {
        const inspector = await prisma.user.findUniqueOrThrow({
            where: { email: accounts.inspector.email },
            select: { id: true },
        });
        const deactivation = await request(`/api/admin/users/${inspector.id}`, {
            method: "PATCH",
            cookie: adminCookie,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ isActive: false }),
        });
        assert.equal(deactivation.status, 200);
        assert.equal((await request("/api/admin/users", { cookie: inspectorCookie })).status, 401);
        assert.equal((await login(accounts.inspector.email)).status, 401);
    });
    it("invalidates a session on logout", async () => {
        const logout = await request("/api/auth/logout", {
            method: "POST",
            cookie: adminCookie,
        });
        assert.equal(logout.status, 200);
        assert.equal((await request("/api/admin/users", { cookie: adminCookie })).status, 401);
    });
    it("preserves an active administrator during concurrent demotions", async () => {
        const firstLogin = await login(accounts.admin.email);
        const secondLogin = await login(accounts.secondAdmin.email);
        const firstCookie = cookieFrom(firstLogin);
        const secondCookie = cookieFrom(secondLogin);
        const first = await prisma.user.findUniqueOrThrow({
            where: { email: accounts.admin.email },
            select: { id: true },
        });
        const second = await prisma.user.findUniqueOrThrow({
            where: { email: accounts.secondAdmin.email },
            select: { id: true },
        });
        const updates = await Promise.all([
            request(`/api/admin/users/${first.id}`, {
                method: "PATCH",
                cookie: secondCookie,
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ role: "INSPECTOR" }),
            }),
            request(`/api/admin/users/${second.id}`, {
                method: "PATCH",
                cookie: firstCookie,
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ role: "INSPECTOR" }),
            }),
        ]);
        assert.ok(updates.some((response) => response.status === 200));
        assert.ok(updates.every((response) => [200, 401, 409].includes(response.status)));
        assert.ok((await prisma.user.count({ where: { role: "ADMIN", isActive: true } })) >= 1);
    });
    it("returns 429 after repeated login attempts for one account and IP", async () => {
        const email = `rate-limit-${fixtureId}@example.test`;
        const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
        for (let attempt = 0; attempt < 5; attempt += 1) {
            assert.equal((await request("/api/auth/login", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ email, password: "incorrect-password-2026" }),
                testIp: ip,
            })).status, 401);
        }
        const limited = await request("/api/auth/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email, password: "incorrect-password-2026" }),
            testIp: ip,
        });
        assert.equal(limited.status, 429);
        assert.ok(Number(limited.headers.get("retry-after")) > 0);
        assert.deepEqual(await limited.json(), {
            error: "Too many sign-in attempts. Try again later.",
        });
    });
});
