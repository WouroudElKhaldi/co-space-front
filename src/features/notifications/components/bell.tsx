"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";

/** A bell in the header with the number of unread notifications. Only shown to signed-in people. */
export function Bell() {
  const t = useTranslations("nav");
  const [n, setN] = useState(0);
  useEffect(() => {
    const load = () =>
      fetch("/api/v1/me/notifications?unread=true&limit=1")
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { unreadCount?: number } | null) => setN(d?.unreadCount ?? 0))
        .catch(() => {});
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 45_000);
    const clear = () => setN(0);
    addEventListener("notices-read", clear);
    addEventListener("focus", load);
    return () => {
      clearInterval(id);
      removeEventListener("notices-read", clear);
      removeEventListener("focus", load);
    };
  }, []);
  return (
    <Link className="bell" data-tour="bell" href="/notifications" aria-label={n ? t("bellUnread", { n }) : t("bell")}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9a6 6 0 1 1 12 0c0 6 2 7.5 2 7.5H4S6 15 6 9Z" />
        <path d="M10 20a2 2 0 0 0 4 0" />
      </svg>
      {n > 0 && <b className="dotn num">{n > 9 ? "9+" : n}</b>}
    </Link>
  );
}
