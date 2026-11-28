import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { GET as adminGoogleCallback } from "../../app/api/v1/admin/google/callback/route";
import {
  ADMIN_GOOGLE_CALLBACK_PATH,
  ADMIN_GOOGLE_PKCE_COOKIE,
  adminGoogleCallbackUrl,
  buildGoogleAuthorizationUrl,
  configuredAdminGoogleEmail,
  createGooglePkcePair,
  isAdminGoogleSignInConfigured,
  isAllowedAdminGoogleOrigin,
  isAuthorizedGoogleAdminIdentity,
  readAdminGooglePkceVerifier,
} from "../../src/server/auth/admin-google-oauth";

function preserveEnv(names: string[]) {
  const prior = new Map(names.map((name) => [name, process.env[name]]));
  return () => {
    for (const [name, value] of prior) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

test("admin Google PKCE uses a random 256-bit verifier and S256 challenge", () => {
  const first = createGooglePkcePair();
  const second = createGooglePkcePair();
  assert.match(first.verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first.verifier, second.verifier);
  assert.equal(first.challenge, createHash("sha256").update(first.verifier).digest("base64url"));
  assert.match(first.challenge, /^[A-Za-z0-9_-]{43}$/);
});

test("Google authorization URL is fixed to the Supabase provider and admin callback", () => {
  const restore = preserveEnv(["NODE_ENV", "VERCEL_ENV"]);
  try {
    Reflect.set(process.env, "NODE_ENV", "test");
    delete process.env.VERCEL_ENV;
    const url = new URL(buildGoogleAuthorizationUrl({
      supabaseUrl: "https://project-ref.supabase.co",
      callbackUrl: `https://track.srishanth.me${ADMIN_GOOGLE_CALLBACK_PATH}`,
      challenge: "c".repeat(43),
    }));
    assert.equal(url.origin, "https://project-ref.supabase.co");
    assert.equal(url.pathname, "/auth/v1/authorize");
    assert.equal(url.searchParams.get("provider"), "google");
    assert.equal(url.searchParams.get("redirect_to"), `https://track.srishanth.me${ADMIN_GOOGLE_CALLBACK_PATH}`);
    assert.equal(url.searchParams.get("code_challenge_method"), "s256");
    assert.equal(url.searchParams.get("scopes"), "openid email profile");
    assert.equal(url.searchParams.get("prompt"), "select_account");
    assert.equal(url.searchParams.has("client_secret"), false);
    assert.throws(() => buildGoogleAuthorizationUrl({
      supabaseUrl: "https://project-ref.supabase.co",
      callbackUrl: "https://attacker.example/callback",
      challenge: "c".repeat(43),
    }));
  } finally {
    restore();
  }
});

test("Google admin callback origin rejects Vercel previews", () => {
  assert.equal(isAllowedAdminGoogleOrigin("https://track.srishanth.me", { NODE_ENV: "production", VERCEL_ENV: "production" }), true);
  assert.equal(isAllowedAdminGoogleOrigin("https://track.srishanth.me", { NODE_ENV: "production", VERCEL_ENV: "preview" }), false);
  assert.equal(adminGoogleCallbackUrl("https://track.srishanth.me/admin", { NODE_ENV: "production", VERCEL_ENV: "production" }),
    `https://track.srishanth.me${ADMIN_GOOGLE_CALLBACK_PATH}`);
  assert.equal(adminGoogleCallbackUrl("https://preview.vercel.app/admin", { NODE_ENV: "production", VERCEL_ENV: "preview" }), null);
  assert.equal(adminGoogleCallbackUrl("http://localhost:3000/admin", { NODE_ENV: "development", VERCEL_ENV: "development" }),
    `http://localhost:3000${ADMIN_GOOGLE_CALLBACK_PATH}`);
});

test("only the configured verified Google identity can enter the admin callback", () => {
  const allowedEmail = "google-admin@example.com";
  const googleUser = {
    email: allowedEmail,
    email_confirmed_at: "2026-11-28T00:00:00Z",
    identities: [{ provider: "google", identity_data: { email: allowedEmail, email_verified: true } }],
  };
  assert.equal(isAuthorizedGoogleAdminIdentity(googleUser, allowedEmail), true);
  assert.equal(isAuthorizedGoogleAdminIdentity({ ...googleUser, email: "other@gmail.com" }, allowedEmail), false);
  assert.equal(isAuthorizedGoogleAdminIdentity({ ...googleUser, email_confirmed_at: null }, allowedEmail), false);
  assert.equal(isAuthorizedGoogleAdminIdentity({ ...googleUser, identities: [{ provider: "email" }] }, allowedEmail), false);
  assert.equal(isAuthorizedGoogleAdminIdentity({
    ...googleUser,
    identities: [{ provider: "google", identity_data: { email: allowedEmail, email_verified: false } }],
  }, allowedEmail), false);
});

test("Google admin email configuration is normalized and never inferred", () => {
  const restore = preserveEnv(["OPENTRACK_ADMIN_GOOGLE_EMAIL"]);
  try {
    delete process.env.OPENTRACK_ADMIN_GOOGLE_EMAIL;
    assert.equal(configuredAdminGoogleEmail(), null);
    process.env.OPENTRACK_ADMIN_GOOGLE_EMAIL = "  Admin@Example.com  ";
    assert.equal(configuredAdminGoogleEmail(), "admin@example.com");
  } finally {
    restore();
  }
});

test("admin Google button requires an allowlist, Supabase Auth URL, and non-preview environment", () => {
  const restore = preserveEnv([
    "OPENTRACK_ADMIN_GOOGLE_EMAIL", "SUPABASE_URL", "VERCEL_ENV", "NODE_ENV",
  ]);
  try {
    process.env.OPENTRACK_ADMIN_GOOGLE_EMAIL = "admin@example.com";
    process.env.SUPABASE_URL = "https://project-ref.supabase.co";
    process.env.VERCEL_ENV = "production";
    Reflect.set(process.env, "NODE_ENV", "production");
    assert.equal(isAdminGoogleSignInConfigured(), true);
    process.env.VERCEL_ENV = "preview";
    assert.equal(isAdminGoogleSignInConfigured(), false);
    delete process.env.VERCEL_ENV;
    assert.equal(isAdminGoogleSignInConfigured(), true);
    process.env.SUPABASE_URL = "http://project-ref.supabase.co";
    assert.equal(isAdminGoogleSignInConfigured(), false);
    process.env.SUPABASE_URL = "https://project-ref.example.com";
    assert.equal(isAdminGoogleSignInConfigured(), false);
    process.env.SUPABASE_URL = "https://project-ref.supabase.co";
    delete process.env.OPENTRACK_ADMIN_GOOGLE_EMAIL;
    assert.equal(isAdminGoogleSignInConfigured(), false);
    process.env.OPENTRACK_ADMIN_GOOGLE_EMAIL = "admin@example.com";
    process.env.SUPABASE_URL = "http://127.0.0.1:54321";
    assert.equal(isAdminGoogleSignInConfigured(), true);
  } finally {
    restore();
  }
});

test("PKCE callback cookie parser accepts one bounded URL-safe verifier", () => {
  const verifier = "v".repeat(43);
  const valid = new Request("https://track.srishanth.me/api/v1/admin/google/callback", {
    headers: { cookie: `unrelated=x; ${ADMIN_GOOGLE_PKCE_COOKIE}=${verifier}` },
  });
  const invalid = new Request("https://track.srishanth.me/api/v1/admin/google/callback", {
    headers: { cookie: `${ADMIN_GOOGLE_PKCE_COOKIE}=bad value` },
  });
  assert.equal(readAdminGooglePkceVerifier(valid), verifier);
  assert.equal(readAdminGooglePkceVerifier(invalid), null);
});

test("Google admin callback logs a fixed failure code without OAuth response data", async () => {
  const restore = preserveEnv([
    "NODE_ENV", "VERCEL_ENV", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY",
  ]);
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  const warnings: unknown[][] = [];
  try {
    Reflect.set(process.env, "NODE_ENV", "production");
    process.env.VERCEL_ENV = "production";
    process.env.SUPABASE_URL = "https://project-ref.supabase.co";
    process.env.SUPABASE_PUBLISHABLE_KEY = "public-test-key";
    globalThis.fetch = (async () => new Response(JSON.stringify({
      error: "invalid_grant",
      error_description: "sensitive-provider-detail admin@example.test",
    }), { status: 401, headers: { "Content-Type": "application/json" } })) as typeof fetch;
    console.warn = (...args: unknown[]) => { warnings.push(args); };

    const code = "authorization-code-must-not-be-logged";
    const verifier = "v".repeat(43);
    const response = await adminGoogleCallback(new Request(
      `https://track.srishanth.me${ADMIN_GOOGLE_CALLBACK_PATH}?code=${code}`,
      { headers: { cookie: `${ADMIN_GOOGLE_PKCE_COOKIE}=${verifier}` } },
    ));

    assert.equal(response.status, 303);
    const location = new URL(response.headers.get("Location") ?? "");
    assert.equal(location.pathname, "/admin");
    assert.equal(location.searchParams.get("auth"), "google-signin-failed");
    assert.equal([...location.searchParams.keys()].length, 1);
    assert.deepEqual(warnings, [["admin_google_callback_failed", {
      reason: "supabase_code_exchange_failed",
      upstreamStatus: 401,
    }]]);
    assert.doesNotMatch(JSON.stringify(warnings), /authorization-code-must-not-be-logged|sensitive-provider-detail|admin@example\.test/);
  } finally {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
    restore();
  }
});
