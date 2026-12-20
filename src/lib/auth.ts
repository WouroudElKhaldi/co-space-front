import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/db/client";
import * as schema from "@/db/schema";
import { resetPasswordEmail, verifyEmail } from "@/emails/templates";
import { sendEmailInBackground } from "./email";
import { env } from "./env";

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

/**
 * The auth server. A function so tests can build one with rate limits on.
 *
 * Roles: sign-up never accepts a role. Everyone starts as a member; an owner is made when their space is
 * approved, and an admin is made with `npm run admin:make -- email`.
 */
export function createAuth(options: { rateLimit?: boolean } = {}) {
  const google = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET;
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification, rateLimit: schema.rateLimit },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      requireEmailVerification: true,
      resetPasswordTokenExpiresIn: HOUR,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        sendEmailInBackground(resetPasswordEmail({ to: user.email, name: user.name, url, locale: (user as { locale?: string }).locale }));
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: DAY,
      sendVerificationEmail: async ({ user, url }) => {
        sendEmailInBackground(verifyEmail({ to: user.email, name: user.name, url, locale: (user as { locale?: string }).locale }));
      },
    },
    socialProviders: google ? { google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! } } : {},
    account: { accountLinking: { enabled: true, trustedProviders: ["google"] } },
    user: {
      additionalFields: {
        // input: false means a sign-up or profile request can never set it.
        role: { type: "string", required: false, defaultValue: "member", input: false },
        locale: { type: "string", required: false, defaultValue: "en", input: true },
      },
    },
    session: { expiresIn: 30 * DAY, updateAge: DAY },
    rateLimit: {
      enabled: options.rateLimit ?? env.NODE_ENV !== "test",
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: HOUR, max: 10 },
        "/request-password-reset": { window: HOUR, max: 5 },
        "/send-verification-email": { window: HOUR, max: 5 },
      },
    },
    advanced: {
      useSecureCookies: env.NODE_ENV === "production",
      ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip"] },
    },
    plugins: [nextCookies()],
  });
}

export const auth = createAuth();
export type Auth = typeof auth;
