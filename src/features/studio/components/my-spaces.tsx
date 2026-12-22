"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { money } from "@/features/spaces/components/types";
import { Link, useRouter } from "@/i18n/navigation";

type Mine = { slug: string; name: string; status: "draft" | "pending" | "approved" | "rejected" | "archived"; reviewNote: string | null; access?: { isOwner: boolean }; city: { nameEn: string; nameAr: string | null } | string | null };

/** What the overview knows about a space, beside its name and status. */
export type SpaceNumbers = { slug: string; name: string; coverUrl: string | null; rating: number | null; reviewCount: number; weekBookings: number; weekRevenueCents: number | null };

/** The spaces I listed, one line each: how the week looks, and where each one stands. The numbers fill in when they arrive. */
export function MySpaces({ numbers = [], currency = "USD", url = "/api/v1/me/spaces" }: { numbers?: SpaceNumbers[]; currency?: string; url?: string }) {
  const locale = useLocale();
  const t = useTranslations("studio.list");
  const router = useRouter();
  const [items, setItems] = useState<Mine[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(url)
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
  }, [router, url]);

  const resubmit = async (slug: string) => {
    const res = await fetch(`/api/v1/studio/spaces/${slug}/submit`, { method: "POST" }).catch(() => null);
    if (res?.ok) setItems((all) => all?.map((s) => (s.slug === slug ? { ...s, status: "pending", reviewNote: null } : s)) ?? null);
  };

  if (failed) return <p className="note bad" role="alert">{t("failed")}</p>;
  if (!items) return <p className="note">{t("loading")}</p>;
  const cityOf = (c: Mine["city"]) => (typeof c === "string" ? c : ((locale === "ar" && c?.nameAr) || c?.nameEn));
  return (
    <section className="block" aria-labelledby="my-spaces">
      <h2 className="hd2" id="my-spaces">{t("title")}</h2>
      {items.length === 0 ? (
        <p className="none card">{t("empty")}</p>
      ) : (
        <div className="sheet" data-tour="studio-list">
          <table>
            <thead>
              <tr>
                <th scope="col">{t("space")}</th>
                <th scope="col" className="wide end">{t("week")}</th>
                <th scope="col" className="wide end">{t("revenue")}</th>
                <th scope="col" className="wide">{t("rating")}</th>
                <th scope="col">{t("statusTitle")}</th>
                <th scope="col"><span className="sr-only">{t("actions")}</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((s, i) => {
                const n = numbers.find((x) => x.slug === s.slug);
                return (
                  <tr key={s.slug}>
                    <td>
                      <div className="who">
                        <span className="thumb">{n?.coverUrl ? <Photo src={n.coverUrl} sizes="48px" /> : <Icon name="place" />}</span>
                        <div>
                          {s.status === "approved" ? <Link href={`/studio/${s.slug}`}>{n?.name ?? s.name}</Link> : <b>{n?.name ?? s.name}</b>}
                          <span>{cityOf(s.city)}</span>
                          {s.status === "rejected" && s.reviewNote && <span data-tour="studio-card-note">{t("note")}: {s.reviewNote}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="wide end"><span className="num">{n?.weekBookings ?? "–"}</span></td>
                    <td className="wide end"><span className="num">{n && n.weekRevenueCents !== null ? money(n.weekRevenueCents, currency, locale) : "–"}</span></td>
                    <td className="wide">{n?.rating ? <span className="rate"><i className="star" aria-hidden="true">★</i> <b className="num">{n.rating.toFixed(1)}</b> <small className="num">({n.reviewCount})</small></span> : "–"}</td>
                    <td><span className={`st ${s.status}`} data-tour={i === 0 ? "studio-card-status" : undefined}>{t(`status.${s.status}`)}</span></td>
                    <td className="end">
                      {s.status === "approved" && <Link className="btn soft" href={`/studio/${s.slug}`} data-tour="studio-open-button">{t("manage")}</Link>}
                      {s.status === "draft" && <Link className="btn" href={`/studio/${s.slug}/setup?step=publish`}>{t("finish")}</Link>}
                      {s.status === "pending" && <Link className="btn soft" href={`/studio/${s.slug}#plan`} data-tour="studio-draw-button">{t("draw")}</Link>}
                      {s.status === "rejected" && <Link className="btn soft" href={`/studio/${s.slug}/setup`}>{t("edit")}</Link>}
                      {s.status === "rejected" && <button className="btn soft" data-tour="studio-resubmit" onClick={() => void resubmit(s.slug)}>{t("resubmit")}</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
