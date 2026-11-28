import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clearAccountLoginAttempts,
  consumeLoginAttempt,
  getClientIp,
  LOGIN_RATE_LIMIT_WINDOW_MS,
} from "../lib/login-rate-limit";
import { isSameOriginRequest } from "../lib/request-security";

describe("request security", () => {
  it("rejects missing or mismatched origins and accepts the application's origin", () => {
    assert.equal(isSameOriginRequest(new Request("https://app.example.test/api/mutate")), false);
    assert.equal(
      isSameOriginRequest(
        new Request("https://app.example.test/api/mutate", {
          method: "POST",
          headers: { origin: "https://attacker.example.test" },
        }),
      ),
      false,
    );
    assert.equal(
      isSameOriginRequest(
        new Request("https://app.example.test/api/mutate", {
          method: "POST",
          headers: { origin: "https://app.example.test" },
        }),
      ),
      true,
    );
    assert.equal(
      isSameOriginRequest(
        new Request("http://localhost:3000/api/mutate", {
          method: "POST",
          headers: {
            host: "app.example.test",
            origin: "https://app.example.test",
            "x-forwarded-proto": "https",
          },
        }),
      ),
      true,
    );
  });

  it("uses the first forwarded address and falls back to the real IP", () => {
    assert.equal(
      getClientIp(
        new Request("https://app.example.test", {
          headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" },
        }),
      ),
      "203.0.113.5",
    );
    assert.equal(
      getClientIp(
        new Request("https://app.example.test", {
          headers: { "x-real-ip": "203.0.113.8" },
        }),
      ),
      "203.0.113.8",
    );
  });
});

describe("login rate limiting", () => {
  it("limits both an account and an IP, and expires attempts after the window", () => {
    const now = Date.now();
    const email = `limit-${crypto.randomUUID()}@example.test`;
    const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      assert.equal(consumeLoginAttempt(email, ip, now + attempt).allowed, true);
    }

    const accountLimit = consumeLoginAttempt(email, ip, now + 5);
    assert.equal(accountLimit.allowed, false);
    if (!accountLimit.allowed) assert.ok(accountLimit.retryAfterSeconds > 0);

    clearAccountLoginAttempts(email);
    assert.equal(consumeLoginAttempt(email, `${ip}-new`, now + 6).allowed, true);

    const sharedIp = `${ip}-shared`;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      assert.equal(
        consumeLoginAttempt(`other-${attempt}-${email}`, sharedIp, now + 10 + attempt).allowed,
        true,
      );
    }
    const ipLimit = consumeLoginAttempt(`last-${email}`, sharedIp, now + 50);
    assert.equal(ipLimit.allowed, false);

    assert.equal(
      consumeLoginAttempt(email, ip, now + LOGIN_RATE_LIMIT_WINDOW_MS + 1).allowed,
      true,
    );
  });
});
