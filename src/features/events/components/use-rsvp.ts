"use client";

import { useCallback, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import type { EventItem } from "./types";

/**
 * Taking and giving back a place. The server answers with the event as it now stands, so the seat
 * count and "you're in" always come from it. Someone who is not signed in is sent to sign in first.
 */
export function useRsvp(onChange: (e: EventItem) => void) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const toggle = useCallback(
    async (e: EventItem, going: boolean) => {
      setBusy(e.id);
      setProblem(null);
      try {
        const res = await fetch(`/api/v1/events/${e.id}/rsvp`, { method: going ? "DELETE" : "POST" });
        if (res.status === 401) return router.push("/sign-in?next=/events");
        if (res.ok) return onChange((await res.json()) as EventItem);
        setProblem(res.status === 409 ? "full" : "failed");
      } catch {
        setProblem("failed");
      } finally {
        setBusy(null);
      }
    },
    [onChange, router],
  );

  return { toggle, busy, problem, clear: () => setProblem(null) };
}
