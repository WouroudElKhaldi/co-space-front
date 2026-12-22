import { eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@/db/schema";
import { forbidden } from "@/lib/errors";

// A person is either booking (they can book spaces) or hosting (they can list their own), and switches between the two.

export type Mode = "booking" | "hosting";

/** Until someone has switched, people who own or work in a space are hosting and everyone else is booking. */
export async function modeOf(userId: string) {
  const [row] = await db
    .select({
      mode: s.user.mode,
      hasStudio: sql<boolean>`${s.user.role} = 'owner' or exists (select 1 from spaces x where x.owner_id = ${userId}) or exists (select 1 from space_members m where m.user_id = ${userId})`,
    })
    .from(s.user)
    .where(eq(s.user.id, userId));
  const hasStudio = Boolean(row?.hasStudio);
  return { hasStudio, mode: row?.mode ?? ((hasStudio ? "hosting" : "booking") as Mode) };
}

/** Refuses the request unless the person is in that mode. `details.switchTo` tells the page which switch to offer. */
export async function requireMode(userId: string, mode: Mode) {
  if ((await modeOf(userId)).mode === mode) return;
  throw forbidden(mode === "booking" ? "You are hosting now. Switch to booking to book a space." : "You are booking now. Switch to hosting to list a space.", { switchTo: mode });
}
