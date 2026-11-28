import assert from "node:assert/strict";
import test from "node:test";
import { isBoundedRefreshToken } from "../../src/server/auth/refresh-token";

test("accepts short opaque refresh tokens issued by the auth provider", () => {
  assert.equal(isBoundedRefreshToken("a".repeat(12)), true);
});

test("rejects empty, non-string, and oversized refresh tokens", () => {
  assert.equal(isBoundedRefreshToken(""), false);
  assert.equal(isBoundedRefreshToken(null), false);
  assert.equal(isBoundedRefreshToken("a".repeat(4097)), false);
});
