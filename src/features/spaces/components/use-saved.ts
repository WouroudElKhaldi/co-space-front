"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";

/** Which spaces this visitor has saved. Not signed in: nothing is saved, and the heart asks them to sign in. */
export function useSaved() {
  const router = useRouter();
  const [saved, setSaved] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch("/api/v1/me/saved/slugs")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: string[]; slugs?: string[] } | string[] | null) => {
        const list = Array.isArray(d) ? d : (d?.slugs ?? d?.items ?? []);
        setSaved(new Set(list));
      })
      .catch(() => {});
  }, []);

  const toggle = useCallback(
    async (slug: string) => {
      const was = saved.has(slug);
      const next = new Set(saved);
      was ? next.delete(slug) : next.add(slug);
      setSaved(next);
      const res = await fetch(`/api/v1/spaces/${slug}/save`, { method: was ? "DELETE" : "PUT" }).catch(() => null);
      if (res?.status === 401) {
        setSaved(saved);
        router.push("/sign-in?next=/spaces");
      } else if (!res?.ok) setSaved(saved);
    },
    [saved, router],
  );

  return { saved, toggle };
}
