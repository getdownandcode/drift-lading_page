import { auth, currentUser } from "@clerk/nextjs/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

export interface SyncedUser {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  phone: string | null;
  role: string;
  isNewSignup: boolean;
}

export async function ensureClerkUserSynced(): Promise<SyncedUser | null> {
  const { userId } = await auth();
  if (!userId) return null;

  const clerkUser = await currentUser();
  if (!clerkUser) return null;

  const rawEmail =
    clerkUser.primaryEmailAddress?.emailAddress ??
    clerkUser.emailAddresses[0]?.emailAddress ??
    "";
  const email = rawEmail.trim().toLowerCase() || null;
  const emailVerified = clerkUser.primaryEmailAddress?.verification?.status === "verified";
  const username = clerkUser.username?.trim() || null;
  const rawPhone =
    clerkUser.primaryPhoneNumber?.phoneNumber ??
    clerkUser.phoneNumbers[0]?.phoneNumber ??
    "";
  const phone = rawPhone.trim() || null;
  const fullName = [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ").trim();
  const name = fullName || username || email || phone || "Drift User";
  const image = clerkUser.imageUrl || null;
  const clerkRole = clerkUser.publicMetadata?.role === "admin" ? "admin" : "user";

  return db.transaction(async (tx) => {
    const userResult = await tx.execute<{ role: string }>(sql`
      INSERT INTO "user" (id, name, email, "emailVerified", image, role, username, phone)
      VALUES (${clerkUser.id}, ${name}, ${email}, ${emailVerified}, ${image}, ${clerkRole}, ${username}, ${phone})
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        email = COALESCE(EXCLUDED.email, "user".email),
        "emailVerified" = EXCLUDED."emailVerified",
        image = EXCLUDED.image,
        username = COALESCE(EXCLUDED.username, "user".username),
        phone = COALESCE(EXCLUDED.phone, "user".phone),
        role = CASE WHEN "user".role = 'admin' THEN 'admin' ELSE EXCLUDED.role END,
        "updatedAt" = now()
      RETURNING role
    `);

    const resolvedRole = userResult[0]?.role ?? clerkRole;

    const existingTrial = await tx.execute<{ id: string }>(sql`
      SELECT id::text AS id FROM trial_users WHERE user_id = ${clerkUser.id} LIMIT 1
    `);
    const existingSub = await tx.execute<{ id: string }>(sql`
      SELECT id::text AS id FROM pro_subscriptions WHERE user_id = ${clerkUser.id} LIMIT 1
    `);

    let isNewSignup = false;
    if (existingTrial.length === 0 && existingSub.length === 0) {
      const insertedTrial = await tx.execute<{ id: string }>(sql`
        INSERT INTO trial_users (user_id, email, source, status, trial_ends_at)
        VALUES (${clerkUser.id}, ${email}, 'web', 'active', now() + interval '14 days')
        ON CONFLICT (user_id) DO NOTHING
        RETURNING id::text AS id
      `);
      const trialID = insertedTrial[0]?.id;
      if (trialID) {
        isNewSignup = true;
        await tx.execute(sql`
          INSERT INTO subscription_transitions (user_id, trial_user_id, from_state, to_state, trigger_source)
          VALUES (${clerkUser.id}, ${trialID}::uuid, 'none', 'trial', 'clerk_signup')
        `);
      }
    }

    return {
      id: clerkUser.id,
      name,
      email,
      username,
      phone,
      role: resolvedRole,
      isNewSignup,
    };
  });
}
