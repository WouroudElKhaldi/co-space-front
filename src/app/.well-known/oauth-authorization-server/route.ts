import { env } from "@/lib/env";

// How an AI app finds the sign-in and token addresses.
export const GET = () => {
  const site = env.BETTER_AUTH_URL.replace(/\/$/, "");
  return Response.json(
    {
      issuer: site,
      authorization_endpoint: `${site}/oauth/workspace`,
      token_endpoint: `${site}/api/oauth/token`,
      registration_endpoint: `${site}/api/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["read", "write"],
    },
    { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" } },
  );
};
