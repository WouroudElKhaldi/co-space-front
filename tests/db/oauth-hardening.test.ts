import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { authenticateKey } from "@/features/mcp/auth";
import { adminServer, guestServer, ownerServer } from "@/features/mcp/tools";
import { authorize, authorizeBody, cleanupOAuth, describeRequest, exchange, registerClient, registerClientBody, tokenBody } from "@/features/mcp/oauth";
import { McpAuthError } from "@/lib/mcp";
import { makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(async () => {
  await db.execute(sql`delete from oauth_clients where name like 'Hardening %'`);
  await f.cleanup();
});

const redirect = "http://localhost:6274/callback";
const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const bearer = (t: string) => new Request("http://localhost/api/mcp", { headers: { authorization: `Bearer ${t}` } });

async function connect(name = "Hardening app") {
  const client = await registerClient(registerClientBody.parse({ client_name: name, redirect_uris: [redirect] }));
  const { redirectTo } = await authorize({ user: f.users.owner, body: authorizeBody.parse({ clientId: client.client_id, redirectUri: redirect, codeChallenge: challenge, target: { kind: "space", slug: f.slug }, canWrite: false }) });
  const tokens = await exchange(tokenBody.parse({ grant_type: "authorization_code", code: new URL(redirectTo).searchParams.get("code")!, code_verifier: verifier, redirect_uri: redirect, client_id: client.client_id }));
  return { client, tokens };
}
const refresh = (token: string, clientId: string, now?: Date) => exchange(tokenBody.parse({ grant_type: "refresh_token", refresh_token: token, client_id: clientId }), now);

describe("refresh tokens", () => {
  it("a copied token used later disconnects the app, but two quick refreshes do not", async () => {
    const { client, tokens } = await connect();
    const t0 = new Date();
    const first = await refresh(tokens.refresh_token, client.client_id, t0);
    // An honest app that refreshed twice at once: the second only gets an error, the connection lives.
    await expect(refresh(tokens.refresh_token, client.client_id, new Date(t0.getTime() + 5_000))).rejects.toMatchObject({ code: "invalid_grant" });
    expect((await authenticateKey(bearer(first.access_token), "space")).space?.slug).toBe(f.slug);
    // The old token coming back after the grace time means it was copied: everything is revoked.
    await expect(refresh(tokens.refresh_token, client.client_id, new Date(t0.getTime() + 120_000))).rejects.toMatchObject({ code: "invalid_grant" });
    await expect(authenticateKey(bearer(first.access_token), "space")).rejects.toBeInstanceOf(McpAuthError);
    await expect(refresh(first.refresh_token, client.client_id)).rejects.toMatchObject({ code: "invalid_grant" });
  });

  it("is only spent by the app it was given to", async () => {
    const { client, tokens } = await connect();
    const other = await registerClient(registerClientBody.parse({ client_name: "Hardening other", redirect_uris: [redirect] }));
    await expect(refresh(tokens.refresh_token, other.client_id)).rejects.toMatchObject({ code: "invalid_grant" });
    expect(tokenBody.safeParse({ grant_type: "refresh_token", refresh_token: tokens.refresh_token }).success).toBe(false);
    // The wrong try did not spend it.
    const ok = await refresh(tokens.refresh_token, client.client_id);
    expect(ok.access_token).toBeTruthy();
  });
});

describe("registration", () => {
  it("accepts only known app links and plain addresses", () => {
    const ok = (uri: string) => registerClientBody.safeParse({ redirect_uris: [uri] }).success;
    for (const good of ["https://app.example/cb", "http://127.0.0.1:3000/cb", "http://localhost:1/x", "cursor://anysphere.cursor-retrieval/oauth", "vscode://ms-vscode.mcp/cb", "vscode-insiders://x/cb", "windsurf://x/cb", "claude://oauth/cb"]) expect(ok(good), good).toBe(true);
    for (const bad of ["ms-msdt:/id", "search-ms:query=x", "intent://x#Intent;end", "ms-word:ofe|u|https://x", "https://user:pass@app.example/cb", "https://u@app.example/cb", "http://app.example/cb", "javascript:alert(1)", "file:///etc/passwd", "myapp://cb"]) expect(ok(bad), bad).toBe(false);
  });

  it("refuses names with hidden or right-to-left characters", () => {
    const ok = (name: string) => registerClientBody.safeParse({ client_name: name, redirect_uris: [redirect] }).success;
    expect(ok("Claude")).toBe(true);
    expect(ok("مساعد")).toBe(true);
    for (const bad of ["Cla\u202Eude", "Cla\u200Bude", "Cla\nude", "Cla\u0000ude", "\u2066Claude", "Cla\u2028ude"]) expect(ok(bad), JSON.stringify(bad)).toBe(false);
  });

  it("is tidied daily: unused apps, spent codes and old tokens go; live connections stay", async () => {
    const live = await connect("Hardening live");
    const idle = await registerClient(registerClientBody.parse({ client_name: "Hardening idle", redirect_uris: [redirect] }));
    const fresh = await registerClient(registerClientBody.parse({ client_name: "Hardening fresh", redirect_uris: [redirect] }));
    await db.execute(sql`update oauth_clients set created_at = now() - interval '2 days' where id in (${idle.client_id}, ${live.client.client_id})`);
    await authorize({ user: f.users.owner, body: authorizeBody.parse({ clientId: live.client.client_id, redirectUri: redirect, codeChallenge: challenge, target: { kind: "space", slug: f.slug }, canWrite: false }) });
    await db.execute(sql`update oauth_codes set expires_at = now() - interval '1 hour' where client_id = ${live.client.client_id}`);
    // A used refresh token is kept while it is still valid, so a copy can be noticed.
    const swapped = await refresh(live.tokens.refresh_token, live.client.client_id);
    const result = await cleanupOAuth();
    expect(result.oauthClientsRemoved).toBeGreaterThanOrEqual(1);
    const ids = ((await db.execute(sql`select id from oauth_clients`)).rows as { id: string }[]).map((r) => r.id);
    expect(ids).not.toContain(idle.client_id);
    expect(ids).toContain(fresh.client_id);
    expect(ids).toContain(live.client.client_id);
    expect(((await db.execute(sql`select count(*)::int as n from oauth_codes where client_id = ${live.client.client_id}`)).rows[0] as { n: number }).n).toBe(0);
    expect(((await db.execute(sql`select count(*)::int as n from oauth_tokens where refresh_hash = ${createHash("sha256").update(live.tokens.refresh_token).digest("hex")}`)).rows[0] as { n: number }).n).toBe(1);
    await db.execute(sql`update oauth_tokens set refresh_expires_at = now() - interval '1 minute' where key_id in (select id from api_keys where client_id = ${live.client.client_id})`);
    expect((await cleanupOAuth()).oauthTokensRemoved).toBeGreaterThanOrEqual(2);
    expect(((await db.execute(sql`select count(*)::int as n from oauth_tokens where key_id in (select id from api_keys where client_id = ${live.client.client_id})`)).rows[0] as { n: number }).n).toBe(0);
    void swapped;
  });
});

describe("approval and discovery", () => {
  it("offers only the spaces the person owns or works in", async () => {
    const client = await registerClient(registerClientBody.parse({ client_name: "Hardening list", redirect_uris: [redirect] }));
    const query = { client_id: client.client_id, redirect_uri: redirect };
    expect((await describeRequest({ user: f.users.owner, query })).spaces.map((s) => s.slug)).toContain(f.slug);
    // An admin who owns nothing is offered the admin desk, not every space on the site.
    const admin = await describeRequest({ user: f.users.admin, query });
    expect(admin.admin).toBe(true);
    expect(admin.spaces).toEqual([]);
    expect((await describeRequest({ user: f.users.member, query })).spaces).toEqual([]);
  });

  it("asks owner and admin apps to sign in already at initialize, but not visitors", async () => {
    const init = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } };
    await expect(ownerServer(init, () => authenticateKey(new Request("http://localhost/api/mcp"), "space"))).rejects.toBeInstanceOf(McpAuthError);
    await expect(adminServer(init, () => authenticateKey(new Request("http://localhost/api/mcp/admin"), "admin"))).rejects.toBeInstanceOf(McpAuthError);
    expect(await guestServer(init)).toMatchObject({ result: { serverInfo: { name: "cospace-guest" } } });
    const { tokens } = await connect("Hardening init");
    expect(await ownerServer(init, () => authenticateKey(bearer(tokens.access_token), "space"))).toMatchObject({ result: { serverInfo: { name: "cospace-studio" } } });
  });
});
