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
    inactive: {
        name: "Inactive Integration Inspector",
        email: `inactive-${fixtureId}@example.test`,
        role: "INSPECTOR",
        isActive: false,
    },
};
const fixtureIds = [];
let adminCookie = "";
let inspectorCookie = "";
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
    });
    after(async () => {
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
