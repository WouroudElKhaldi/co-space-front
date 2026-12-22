import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authenticateKey } from "@/features/mcp/auth";
import { listKeys, disconnectApp } from "@/features/mcp/keys";
import { authorize, authorizeBody, describeRequest, exchange, registerClient, registerClientBody, tokenBody } from "@/features/mcp/oauth";
import { McpAuthError } from "@/lib/mcp";
import { makeFixture, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => {
  f = await makeFixture();
});
afterAll(async () => {
  await f.cleanup();
});

const redirect = "http://localhost:6274/callback";
const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const bearer = (t: string) => new Request("http://localhost/api/mcp", { headers: { authorization: `Bearer ${t}` } });
const codeOf = (url: string) => new URL(url).searchParams.get("code")!;

describe("OAuth for AI apps", () => {
  it("registers only safe redirect addresses", () => {
    expect(registerClientBody.safeParse({ client_name: "x", redirect_uris: ["https://app.example/cb"] }).success).toBe(true);
    expect(registerClientBody.safeParse({ redirect_uris: [redirect] }).success).toBe(true);
    for (const bad of ["http://evil.example/cb", "javascript:alert(1)", "https://app.example/cb#x", "not a url"]) expect(registerClientBody.safeParse({ redirect_uris: [bad] }).success).toBe(false);
  });

  it("goes from registration to a working, revocable connection", async () => {
    const client = await registerClient(registerClientBody.parse({ client_name: "Test Assistant", redirect_uris: [redirect] }));
    const owner = f.users.owner;
    const asked = await describeRequest({ user: owner, query: { client_id: client.client_id, redirect_uri: redirect } });
    expect(asked.client.name).toBe("Test Assistant");
    expect(asked.spaces.map((s) => s.slug)).toContain(f.slug);
    expect(asked.admin).toBe(false);
    // An unknown app or another address gets nothing.
    await expect(describeRequest({ user: owner, query: { client_id: client.client_id, redirect_uri: "http://localhost:1/other" } })).rejects.toMatchObject({ status: 404 });
    await expect(describeRequest({ user: owner, query: { client_id: "nope", redirect_uri: redirect } })).rejects.toMatchObject({ status: 404 });

    const body = (over: object = {}) => authorizeBody.parse({ clientId: client.client_id, redirectUri: redirect, codeChallenge: challenge, state: "abc", target: { kind: "space", slug: f.slug }, canWrite: true, ...over });
    // Not for a space they cannot connect, nor the admin desk.
    await expect(authorize({ user: f.users.otherOwner, body: body() })).rejects.toMatchObject({ status: 404 });
    await expect(authorize({ user: owner, body: body({ target: { kind: "admin" } }) })).rejects.toMatchObject({ status: 404 });
    expect(new URL((await authorize({ user: owner, body: body({ deny: true }) })).redirectTo).searchParams.get("error")).toBe("access_denied");

    const { redirectTo } = await authorize({ user: owner, body: body() });
    expect(new URL(redirectTo).searchParams.get("state")).toBe("abc");
    const code = codeOf(redirectTo);
    const grab = (over: object) => tokenBody.parse({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirect, client_id: client.client_id, ...over });
    await expect(exchange(grab({ code_verifier: randomBytes(32).toString("base64url") }))).rejects.toMatchObject({ code: "invalid_grant" });
    // The code was spent by the failed try: it works once, whatever happens.
    await expect(exchange(grab({}))).rejects.toMatchObject({ code: "invalid_grant" });

    const second = codeOf((await authorize({ user: owner, body: body() })).redirectTo);
    await expect(exchange(tokenBody.parse({ grant_type: "authorization_code", code: second, code_verifier: verifier, redirect_uri: redirect, client_id: "other" }))).rejects.toMatchObject({ code: "invalid_grant" });
    const third = codeOf((await authorize({ user: owner, body: body() })).redirectTo);
    const tokens = await exchange(tokenBody.parse({ grant_type: "authorization_code", code: third, code_verifier: verifier, redirect_uri: redirect, client_id: client.client_id }));
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3600 });

    const ctx = await authenticateKey(bearer(tokens.access_token), "space");
    expect(ctx).toMatchObject({ canWrite: true, user: { id: owner.id }, space: { slug: f.slug } });
    await expect(authenticateKey(bearer(tokens.access_token), "admin")).rejects.toBeInstanceOf(McpAuthError);
    await expect(authenticateKey(bearer(tokens.access_token), "space", new Date(Date.now() + 2 * 3600 * 1000))).rejects.toBeInstanceOf(McpAuthError);

    const listed = await listKeys({ user: owner, slug: f.slug });
    expect(listed.apps).toEqual([expect.objectContaining({ name: "Test Assistant" })]);
    expect(listed.items).toEqual([]);

    // Refreshing hands out new tokens and spends the old refresh token.
    const next = await exchange(tokenBody.parse({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client.client_id }));
    await expect(exchange(tokenBody.parse({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client.client_id }))).rejects.toMatchObject({ code: "invalid_grant" });
    await expect(authenticateKey(bearer(tokens.access_token), "space")).rejects.toBeInstanceOf(McpAuthError);
    expect((await authenticateKey(bearer(next.access_token), "space")).keyId).toBe(ctx.keyId);

    // Someone else cannot disconnect it; the owner can, and it stops at once.
    await expect(disconnectApp({ user: f.users.otherOwner, slug: f.slug, id: listed.apps[0]!.id })).rejects.toMatchObject({ status: 404 });
    await disconnectApp({ user: owner, slug: f.slug, id: listed.apps[0]!.id });
    await expect(authenticateKey(bearer(next.access_token), "space")).rejects.toBeInstanceOf(McpAuthError);
    await expect(exchange(tokenBody.parse({ grant_type: "refresh_token", refresh_token: next.refresh_token, client_id: client.client_id }))).rejects.toMatchObject({ code: "invalid_grant" });
    expect((await listKeys({ user: owner, slug: f.slug })).apps).toEqual([]);
  });

  it("lets only admins connect the admin desk", async () => {
    const client = await registerClient(registerClientBody.parse({ redirect_uris: [redirect] }));
    const asked = await describeRequest({ user: f.users.admin, query: { client_id: client.client_id, redirect_uri: redirect } });
    expect(asked.admin).toBe(true);
    const { redirectTo } = await authorize({ user: f.users.admin, body: authorizeBody.parse({ clientId: client.client_id, redirectUri: redirect, codeChallenge: challenge, target: { kind: "admin" }, canWrite: false }) });
    const tokens = await exchange(tokenBody.parse({ grant_type: "authorization_code", code: codeOf(redirectTo), code_verifier: verifier, redirect_uri: redirect, client_id: client.client_id }));
    expect((await authenticateKey(bearer(tokens.access_token), "admin")).kind).toBe("admin");
  });
});
