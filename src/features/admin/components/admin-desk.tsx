"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";

type Status = "pending" | "approved" | "rejected" | "archived";
type AdminSpace = { slug: string; name: string; status: Status; reviewNote: string | null; createdAt: string; address: string; city: { nameEn: string }; ownerName: string; ownerEmail: string; rooms: number };
type Enquiry = { id: string; topic: string; name: string; email: string; message: string; extra: string | null; status: "new" | "answered" | "closed"; createdAt: string };
type Page<T> = { items: T[]; nextCursor: string | null; waiting?: number };

/** The team's desk: spaces waiting for a yes, and the messages people sent. Only an admin gets answers from the server. */
export function AdminDesk() {
  const t = useTranslations("admin");
  const [tab, setTab] = useState<"spaces" | "enquiries">("spaces");
  const [waiting, setWaiting] = useState<number | null>(null);
  const [fresh, setFresh] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  // The desk stays live: every half minute it asks again, so a new space or message shows up without a reload.
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && setTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    let live = true;
    fetch("/api/v1/admin/enquiries?status=new&limit=50")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items: unknown[] } | null) => live && d && setFresh(d.items.length))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [tick]);

  return (
    <>
      <ul className="tiles two" aria-label={t("summary")}>
        <li className={waiting ? "hot" : ""}><b className="num">{waiting ?? "–"}</b><span>{t("tileSpaces")}</span></li>
        <li className={fresh ? "hot" : ""}><b className="num">{fresh === null ? "–" : fresh >= 50 ? "50+" : fresh}</b><span>{t("tileMessages")}</span></li>
      </ul>
      <div className="chips">
        <button aria-pressed={tab === "spaces"} onClick={() => setTab("spaces")}>{t("tabs.spaces")}{waiting ? ` (${waiting})` : ""}</button>
        <button aria-pressed={tab === "enquiries"} onClick={() => setTab("enquiries")}>{t("tabs.enquiries")}{fresh ? ` (${fresh >= 50 ? "50+" : fresh})` : ""}</button>
      </div>
      {tab === "spaces" ? <Spaces onWaiting={setWaiting} tick={tick} /> : <Enquiries tick={tick} />}
    </>
  );
}

/** Loads a page and keeps what has been loaded. Sends a person who is not an admin back home. */
function usePaged<T>(url: string, onWaiting?: (n: number) => void, tick = 0) {
  const router = useRouter();
  const [items, setItems] = useState<T[] | null>(null);
  const [more, setMore] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const fetchPage = useCallback((cursor?: string) => fetch(`${url}${url.includes("?") ? "&" : "?"}limit=30${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`), [url]);
  const apply = useCallback(
    async (res: Response | null, add: boolean) => {
      if (res && (res.status === 401 || res.status === 404)) return router.replace(res.status === 401 ? "/sign-in?next=/admin" : "/");
      if (!res?.ok) return setFailed(true);
      const page = (await res.json()) as Page<T>;
      setItems((old) => (add ? [...(old ?? []), ...page.items] : page.items));
      setMore(page.nextCursor);
      setFailed(false);
      if (typeof page.waiting === "number") onWaiting?.(page.waiting);
    },
    [router, onWaiting],
  );
  const reload = useCallback(() => fetchPage().then((r) => apply(r, false)).catch(() => setFailed(true)), [fetchPage, apply]);
  useEffect(() => {
    let live = true;
    fetchPage()
      .then((r) => (live ? apply(r, false) : undefined))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [fetchPage, apply, tick]);
  const loadMore = () => (more ? fetchPage(more).then((r) => apply(r, true)).catch(() => setFailed(true)) : undefined);
  return { items, setItems, more, failed, loadMore, reload };
}

function Spaces({ onWaiting, tick }: { onWaiting: (n: number) => void; tick: number }) {
  const t = useTranslations("admin.spaces");
  const [status, setStatus] = useState<Status>("pending");
  const { items, more, failed, loadMore, reload } = usePaged<AdminSpace>(`/api/v1/admin/spaces?status=${status}`, onWaiting, tick);
  const [reject, setReject] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const decide = async (slug: string, action: "approve" | "reject" | "archive") => {
    setBusy(slug);
    setError("");
    const res = await fetch(`/api/v1/admin/spaces/${slug}/decision`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, note: action === "reject" ? note.trim() : undefined }) }).catch(() => null);
    setBusy(null);
    if (!res?.ok) return setError(res?.status === 409 ? t("blocked") : t("failed"));
    setReject(null);
    setNote("");
    await reload();
  };

  return (
    <>
      <div className="chips">
        {(["pending", "approved", "rejected", "archived"] as const).map((k) => (
          <button key={k} aria-pressed={status === k} onClick={() => setStatus(k)}>{t(`status.${k}`)}</button>
        ))}
      </div>
      {error && <p className="note bad" role="alert">{error}</p>}
      {failed && <p className="note bad" role="alert">{t("loadFailed")}</p>}
      {items && items.length === 0 && <div className="empty"><p>{t("empty")}</p></div>}
      <ul className="rows">
        {(items ?? []).map((s) => (
          <li key={s.slug} className="row adm">
            <div className="what">
              <b>{s.name}</b>
              <span>{s.address}, {s.city.nameEn} · {t("rooms", { n: s.rooms })}</span>
              <span>{s.ownerName} · <a href={`mailto:${s.ownerEmail}`}>{s.ownerEmail}</a></span>
              {s.reviewNote && <span>{t("note")}: {s.reviewNote}</span>}
            </div>
            <div className="side">
              {s.status === "approved" && <Link className="btn soft" href={`/spaces/${s.slug}`}>{t("view")}</Link>}
              {(s.status === "pending" || s.status === "rejected" || s.status === "archived") && <button className="btn" disabled={busy === s.slug} onClick={() => void decide(s.slug, "approve")}>{t("approve")}</button>}
              {s.status === "pending" && <button className="btn soft" onClick={() => setReject(reject === s.slug ? null : s.slug)}>{t("reject")}</button>}
              {s.status === "approved" && <button className="btn soft" disabled={busy === s.slug} onClick={() => void decide(s.slug, "archive")}>{t("archive")}</button>}
            </div>
            {reject === s.slug && (
              <form className="rv" onSubmit={(e) => (e.preventDefault(), void decide(s.slug, "reject"))}>
                <label>{t("why")}<textarea rows={3} required minLength={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
                <button className="btn" disabled={busy === s.slug}>{t("sendNo")}</button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {more && <button className="btn soft more" onClick={() => void loadMore()}>{t("more")}</button>}
    </>
  );
}

function Enquiries({ tick }: { tick: number }) {
  const t = useTranslations("admin.enquiries");
  const locale = useLocale();
  const [status, setStatus] = useState<"new" | "answered" | "closed">("new");
  const { items, setItems, more, failed, loadMore } = usePaged<Enquiry>(`/api/v1/admin/enquiries?status=${status}`, undefined, tick);
  const [error, setError] = useState("");

  const mark = async (id: string, next: Enquiry["status"]) => {
    setError("");
    const res = await fetch(`/api/v1/enquiries/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: next }) }).catch(() => null);
    if (!res?.ok) return setError(t("failed"));
    setItems((all) => all?.filter((e) => e.id !== id) ?? null);
  };
  const when = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

  return (
    <>
      <div className="chips">
        {(["new", "answered", "closed"] as const).map((k) => (
          <button key={k} aria-pressed={status === k} onClick={() => setStatus(k)}>{t(`status.${k}`)}</button>
        ))}
      </div>
      {error && <p className="note bad" role="alert">{error}</p>}
      {failed && <p className="note bad" role="alert">{t("loadFailed")}</p>}
      {items && items.length === 0 && <div className="empty"><p>{t("empty")}</p></div>}
      <ul className="rows">
        {(items ?? []).map((e) => (
          <li key={e.id} className="row adm">
            <div className="when"><b>{e.name}</b><span className="num">{when(e.createdAt)}</span></div>
            <div className="what">
              <b>{t(`topic.${e.topic as "booking"}`)}</b>
              <span className="msg">{e.message}</span>
              {e.extra && <span>{e.extra}</span>}
              <span><a href={`mailto:${e.email}`}>{e.email}</a></span>
            </div>
            <div className="side">
              {e.status === "new" && <button className="btn" onClick={() => void mark(e.id, "answered")}>{t("answered")}</button>}
              {e.status !== "closed" && <button className="btn soft" onClick={() => void mark(e.id, "closed")}>{t("close")}</button>}
              {e.status === "closed" && <button className="btn soft" onClick={() => void mark(e.id, "new")}>{t("reopen")}</button>}
            </div>
          </li>
        ))}
      </ul>
      {more && <button className="btn soft more" onClick={() => void loadMore()}>{t("more")}</button>}
    </>
  );
}
