import type { db } from "@/db/client";
import * as s from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Records who did what. Called inside the same transaction as the change, so the two always agree. */
export const writeAudit = (ex: typeof db | Tx, entry: { actorId: string | null; action: string; entity: string; entityId: string; data?: Record<string, unknown> }) =>
  ex.insert(s.auditLog).values({ ...entry, data: entry.data ?? {} });
