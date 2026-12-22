"use client";

import { useEffect, useState } from "react";

export type Me = { id: string; name: string; email: string; emailVerified: boolean; role: "member" | "owner" | "admin"; locale: string; hasStudio?: boolean };

/** The signed-in person's own details, or null while loading or when signed out. */
export function useMe(enabled: boolean) {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch("/api/v1/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Me | null) => live && setMe(d))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [enabled]);
  return enabled ? me : null;
}
