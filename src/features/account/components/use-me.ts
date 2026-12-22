"use client";

import { useEffect, useState } from "react";
import { send } from "@/components/send";

export type Me = { id: string; name: string; email: string; emailVerified: boolean; role: "member" | "owner" | "admin"; locale: string; hasStudio?: boolean; mode: Mode };
export type Mode = "booking" | "hosting";

const CHANGED = "cs-me-changed";

/** Switches between booking and hosting; every part of the page that shows the person follows. */
export async function switchMode(mode: Mode) {
  const res = await send("/api/v1/me", "PATCH", { mode });
  if (res.ok) window.dispatchEvent(new Event(CHANGED));
  return res.ok;
}

/** The signed-in person's own details, or null while loading or when signed out. */
export function useMe(enabled: boolean) {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () =>
      fetch("/api/v1/me")
        .then((r) => (r.ok ? r.json() : null))
        .then((d: Me | null) => live && setMe(d))
        .catch(() => {});
    void load();
    window.addEventListener(CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(CHANGED, load);
    };
  }, [enabled]);
  return enabled ? me : null;
}
