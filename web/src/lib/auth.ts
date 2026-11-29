import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins/admin";
import { jwt } from "better-auth/plugins/jwt";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

const optionalSocialProviders = {
  ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        },
      }
    : {}),
  ...(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
    ? {
        github: {
          clientId: process.env.GITHUB_CLIENT_ID,
          clientSecret: process.env.GITHUB_CLIENT_SECRET,
        },
      }
    : {}),
};

function isLocalDevelopmentOrigin(origin: string): boolean {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1"
      || hostname.startsWith("10.") || hostname.startsWith("192.168.")
      || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);
  } catch {
    return false;
  }
}

export const auth = betterAuth({
  appName: "Drift",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", usePlural: false }),
  emailAndPassword: { enabled: true },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          await db.execute(sql`
            INSERT INTO trial_users (user_id, email, source, status, trial_ends_at)
            VALUES (${user.id}, ${user.email}, 'web', 'active', now() + interval '14 days')
            ON CONFLICT (user_id) DO NOTHING
          `);
        },
      },
    },
  },
  socialProviders: optionalSocialProviders,
  user: {
    additionalFields: {
      role: { type: "string", required: false, defaultValue: "user", input: false },
    },
  },
  plugins: [admin({ defaultRole: "user", adminRoles: ["admin"] }), jwt()],
  trustedOrigins: async (request) => {
    const trusted = [process.env.BETTER_AUTH_URL, process.env.NEXT_PUBLIC_APP_URL].filter((origin): origin is string => Boolean(origin));
    const requestOrigin = request?.headers.get("origin");
    if (process.env.NODE_ENV !== "production" && requestOrigin && isLocalDevelopmentOrigin(requestOrigin)) {
      trusted.push(requestOrigin);
    }
    return trusted;
  },
});
