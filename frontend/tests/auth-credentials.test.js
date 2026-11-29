import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { isUserRole, isValidPassword, normalizeEmail, normalizeName, } from "../lib/user-validation.js";
describe("credential validation", () => {
    it("normalizes emails and rejects malformed values", () => {
        assert.equal(normalizeEmail("  Inspector@City.Gov "), "inspector@city.gov");
        assert.equal(normalizeEmail("not-an-email"), null);
        assert.equal(normalizeEmail(" "), null);
    });
    it("trims and bounds user names", () => {
        assert.equal(normalizeName("  Alex Inspector "), "Alex Inspector");
        assert.equal(normalizeName(" "), null);
        assert.equal(normalizeName("a".repeat(101)), null);
    });
    it("enforces bcrypt-compatible password limits and supported roles", () => {
        assert.equal(isValidPassword("correct-horse-battery"), true);
        assert.equal(isValidPassword("short"), false);
        assert.equal(isValidPassword("🔐".repeat(19)), false);
        assert.equal(isUserRole("ADMIN"), true);
        assert.equal(isUserRole("INSPECTOR"), true);
        assert.equal(isUserRole("SUPERUSER"), false);
    });
    it("stores verifiable password hashes rather than the original password", async () => {
        const password = "municipal-password-123";
        const passwordHash = await hashPassword(password);
        assert.notEqual(passwordHash, password);
        assert.equal(await verifyPassword(password, passwordHash), true);
        assert.equal(await verifyPassword("different-password", passwordHash), false);
        assert.equal(await verifyPassword(password), false);
    });
});
