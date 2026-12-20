"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";

type Notice = { id: string; type: string; title: string; body: string | null; data: { spaceSlug?: string; bookingId?: string; eventId?: string } | null; read: boolean; createdAt: string };
const KNOWN = ["booking.requested", "booking.cancelled", "booking.confirmed", "booking.declined", "event.cancelled", "review.added", "space.approved", "space.rejected", "space.archived"];

/** The signed-in person's notifications. Opening the page marks them all as read. */
export function NoticeList() {
  const t = useTranslations("account.notices");
  const locale = useLocale();
  const router = useRouter();
  const [items, setItems] = useState<Notice[] | null>(null);
  const [more, setMore] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  type Page = { items: Notice[]; nextCursor: string | null };
  const fetchPage = useCallback(async (cursor?: string): Promise<Page | "auth" | null> => {
    const res = await fetch(`/api/v1/me/notifications?limit=30${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`).catch(() => null);
    if (res?.status === 401) return "auth";
    return res?.ok ? ((await res.json()) as Page) : null;
  }, []);
  const show = useCallback(
    (page: Page | "auth" | null, add: boolean) => {
      if (page === "auth") return router.replace("/sign-in?next=/notifications");
      if (!page) return setFailed(true);
      setItems((old) => (add ? [...(old ?? []), ...page.items] : page.items));
      setMore(page.nextCursor);
      if (!add && page.items.some((n) => !n.read)) {
        void fetch("/api/v1/me/notifications/read", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).then(() => dispatchEvent(new Event("notices-read")));
      }
    },
    [router],
  );
  useEffect(() => {
    let live = true;
    void fetchPage().then((page) => live && show(page, false));
    return () => {
      live = false;
    };
  }, [fetchPage, show]);

  const when = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  const target = (n: Notice) => (n.data?.bookingId ? "/bookings" : n.data?.eventId ? "/events" : n.data?.spaceSlug ? `/spaces/${n.data.spaceSlug}` : null);

  if (failed) return <p className="note bad" role="alert">{t("failed")}</p>;
  if (!items) return <p className="note">{t("loading")}</p>;
  if (!items.length) return <div className="empty"><p>{t("empty")}</p></div>;
  return (
    <>
      <ul className="rows">
        {items.map((n) => {
          const href = target(n);
          // The title comes from the server in English; known kinds are shown in the reader's language.
          const title = KNOWN.includes(n.type) ? t(`types.${n.type.replace(".", "_")}`) : n.title;
          return (
            <li key={n.id} className={`row notice ${n.read ? "" : "new"}`}>
              <div className="when"><span className="num">{when(n.createdAt)}</span></div>
              <div className="what">
                <b>{title}</b>
                {locale === "en" && n.body && <span>{n.body}</span>}
              </div>
              {href && <div className="side"><Link className="btn soft" href={href}>{t("open")}</Link></div>}
            </li>
          );
        })}
      </ul>
      {more && <button className="btn soft more" onClick={() => void fetchPage(more).then((page) => show(page, true))}>{t("more")}</button>}
    </>
  );
}
