"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";

type Mine = { slug: string; name: string; status: "pending" | "approved" | "rejected" | "archived"; reviewNote: string | null; city: { nameEn: string; nameAr: string | null } | string | null };

/** The spaces I listed, with where each one stands. */
export function MySpaces() {
  const t = useTranslations("studio.list");
  const router = useRouter();
  const [items, setItems] = useState<Mine[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/v1/me/spaces")
      .then(async (r) => {
        if (!live) return;
        if (r.status === 401) return router.replace("/sign-in?next=/studio");
        if (!r.ok) return setFailed(true);
        setItems(((await r.json()) as { items: Mine[] }).items);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [router]);

  const resubmit = async (slug: string) => {
    const res = await fetch(`/api/v1/studio/spaces/${slug}/submit`, { method: "POST" }).catch(() => null);
    if (res?.ok) setItems((all) => all?.map((s) => (s.slug === slug ? { ...s, status: "pending", reviewNote: null } : s)) ?? null);
  };

  if (failed) return <p className="note bad" role="alert">{t("failed")}</p>;
  if (!items) return <p className="note">{t("loading")}</p>;
  return (
    <>
      {items.length === 0 && (
        <div className="empty">
          <p>{t("empty")}</p>
        </div>
      )}
      <ul className="rows">
        {items.map((s) => (
          <li key={s.slug} className="row">
            <div className="what">
              {s.status === "approved" ? <Link href={`/studio/${s.slug}`}>{s.name}</Link> : <b>{s.name}</b>}
              {s.status === "rejected" && s.reviewNote && <span>{t("note")}: {s.reviewNote}</span>}
            </div>
            <div className="side">
              <span className={`st ${s.status}`}>{t(`status.${s.status}`)}</span>
              {s.status === "approved" && <Link className="btn" href={`/studio/${s.slug}`}>{t("manage")}</Link>}
              {s.status === "pending" && <Link className="btn soft" href={`/studio/${s.slug}`}>{t("draw")}</Link>}
              {s.status === "rejected" && <button className="btn soft" onClick={() => void resubmit(s.slug)}>{t("resubmit")}</button>}
            </div>
          </li>
        ))}
      </ul>
      <Link className="btn more" href="/studio/new">{t("add")}</Link>
    </>
  );
}
