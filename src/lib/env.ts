import { z } from "zod";

// Every setting the server needs, checked once at startup. A missing or weak value stops the app early.
// `next build` runs with NODE_ENV=production but without the real secrets; they are checked when the server starts.
const isProduction = process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build";

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().min(1),
    BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
    // In development a fixed value is used so nobody has to set one. Production must provide its own.
    BETTER_AUTH_SECRET: z.string().min(32).default("dev-only-secret-dev-only-secret-0000"),
    // Sends email from the Gmail address in EMAIL_FROM. An app password, never the account's own; Google shows it with spaces.
    GMAIL_APP_PASSWORD: z.string().transform((v) => v.replace(/\s/g, "")).pipe(z.string().length(16, "Must be the 16 letters Google gives")).optional(),
    // Sends email from your own domain instead. Only used when there is no Gmail password.
    RESEND_API_KEY: z.string().min(1).optional(),
    // Vercel sends this as a bearer token to the cron routes.
    CRON_SECRET: z.string().min(16).optional(),
    // Where contact messages that are not about one space go. Without it they are only stored.
    CONTACT_EMAIL: z.string().email().optional(),
    EMAIL_FROM: z.string().min(3).default("CoSpace <onboarding@resend.dev>"),
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  })
  .superRefine((value, ctx) => {
    if (isProduction && !process.env.BETTER_AUTH_SECRET) {
      ctx.addIssue({ code: "custom", path: ["BETTER_AUTH_SECRET"], message: "Required in production" });
    }
    if (isProduction && !value.GMAIL_APP_PASSWORD && !value.RESEND_API_KEY) {
      ctx.addIssue({ code: "custom", path: ["GMAIL_APP_PASSWORD"], message: "Set this or RESEND_API_KEY in production" });
    }
    if (value.GMAIL_APP_PASSWORD && !process.env.EMAIL_FROM) {
      ctx.addIssue({ code: "custom", path: ["EMAIL_FROM"], message: "Set your Gmail address here" });
    }
    if (Boolean(value.GOOGLE_CLIENT_ID) !== Boolean(value.GOOGLE_CLIENT_SECRET)) {
      ctx.addIssue({ code: "custom", path: ["GOOGLE_CLIENT_ID"], message: "Set both Google values or neither" });
    }
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
  throw new Error(`Invalid environment:\n${problems}`);
}

export const env = parsed.data;
