"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PageHeader, Panel, Tiles, TilesLoading, type Tile } from "@/components/site/dash-parts";
import { ViewingBar } from "@/features/admin/components/viewing";
import { Link } from "@/i18n/navigation";
import { type Access, may } from "@/features/team/types";
import { MySpaces, type SpaceNumbers } from "./my-spaces";
import { money } from "@/features/spaces/components/types";

type Overview = {
  person?: { name: string; email: string };
  currency: string;
  totals: { todayBookings: number; todayPeople: number; weekBookings: number; weekRevenueCents: number | null; waitingForAnswer: number };
  spaces: SpaceNumbers[];
  upcoming: { id: string; spaceSlug: string; spaceName: string; memberName: string; roomName: string | null; startsAt: string; endsAt: string; people: number; status: string }[];
  reviews: { spaceSlug: string; spaceName: string; rating: number; text: string | null; memberName: string; createdAt: string }[];
};

/** Numbers and the next things to deal with, across all of an owner's spaces. The requests come first, because people are waiting on them. */
export function StudioOverview({ person }: { /** Someone else's dashboard, for an admin. */ person?: string }) {
  const t = useTranslations("studio.overview");
  const ts = useTranslations("studio.space");
  const tp = useTranslations("admin.people");
  const locale = useLocale();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [access, setAccess] = useState<Record<string, Access | undefined>>({});

  const url = `/api/v1/${person ? `admin/people/${encodeURIComponent(person)}` : "studio"}/overview?locale=${locale}`;
  const spacesUrl = person ? `/api/v1/admin/people/${encodeURIComponent(person)}/spaces` : undefined;
  const [gone, setGone] = useState(false);

  const reload = () =>
    fetch(url)
      .then((r) => (r.ok ? (r.json() as Promise<Overview>) : null))
      .then((d) => d && setData(d))
      .catch(() => {});

  const answer = async (id: string, action: "confirm" | "decline") => {
    setBusy(id);
    const res = await fetch(`/api/v1/bookings/${id}/decision`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    setError(res?.ok ? "" : res?.status === 409 ? ts("answerGone") : ts("answerFailed"));
    await reload();
    setBusy(null);
  };

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(url)
        .then((r) => {
          if (live && person && r.status === 404) setGone(true);
          return r.ok ? (r.json() as Promise<Overview>) : null;
        })
        .then((d) => live && d && setData(d))
        .catch(() => {});
    void load();
    const id = setInterval(load, 30000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [url, person]);

  // What I may do in each space: someone who only sees bookings gets no approve and decline buttons. An admin may do everything.
  useEffect(() => {
    if (person) return;
    let live = true;
    fetch("/api/v1/me/spaces")
      .then((r) => (r.ok ? (r.json() as Promise<{ items: { slug: string; access?: Access }[] }>) : null))
      .then((d) => live && d && setAccess(Object.fromEntries(d.items.map((s) => [s.slug, s.access]))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [person]);

  if (gone) return <p className="none card">{tp("gone")}</p>;
  if (!data)
    return (
      <>
        <TilesLoading n={4} />
        <MySpaces key="spaces" url={spacesUrl} />
      </>
    );
  const { totals: x } = data;
  const when = (iso: string) => new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const tiles: Tile[] = [
    { label: t("waiting"), value: x.waitingForAnswer, hot: x.waitingForAnswer > 0 },
    { label: t("today"), value: x.todayBookings },
    { label: t("people"), value: x.todayPeople },
    ...(x.weekRevenueCents === null ? [] : [{ label: t("week"), value: money(x.weekRevenueCents, data.currency, locale), note: ts("weekNote", { n: x.weekBookings }) }]),
  ];

  const waiting = data.upcoming.filter((b) => b.status === "held");
  const coming = data.upcoming.filter((b) => b.status !== "held");

  return (
    <>
      {data.person && (
        <>
          <ViewingBar name={data.person.name} />
          <PageHeader title={data.person.name} lead={data.person.email} back={{ href: "/admin/people", label: tp("title") }} />
        </>
      )}
      <Tiles label={t("title")} tiles={tiles} />
      <section className="block">
        <h2 className="hd2">
          {t("requests")} {waiting.length > 0 && <i className="count num">{waiting.length}</i>}
        </h2>
        {error && <p className="note bad" role="alert">{error}</p>}
        {waiting.length === 0 ? (
          <p className="none card">{t("noRequests")}</p>
        ) : (
          <ul className="rows">
            {waiting.map((b) => (
              <li key={b.id} className="row">
                <div className="what">
                  <b>{b.memberName}</b>
                  <span>{b.roomName ? `${b.spaceName} · ${b.roomName}` : b.spaceName}</span>
                </div>
                <div className="when">{when(b.startsAt)}</div>
                {may(access[b.spaceSlug], "bookings.manage") && (
                  <div className="side">
                    <button type="button" className="btn" disabled={busy === b.id} onClick={() => void answer(b.id, "confirm")}>
                      {t("yes")}
                    </button>
                    <button type="button" className="btn soft" disabled={busy === b.id} onClick={() => void answer(b.id, "decline")}>
                      {t("no")}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <MySpaces key="spaces" url={spacesUrl} numbers={data.spaces} currency={data.currency} />
      <div className="duo">
        <Panel title={t("coming")}>
          {coming.length === 0 && <p className="none">{t("nothing")}</p>}
          <ul className="lines">
            {coming.map((b) => (
              <li key={b.id}>
                <div>
                  <b>{b.memberName}</b>
                  <span>{b.roomName ? `${b.spaceName} · ${b.roomName}` : b.spaceName}</span>
                </div>
                <time dateTime={b.startsAt}>{when(b.startsAt)}</time>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={t("reviews")}>
          {data.reviews.length === 0 && <p className="none">{t("noReviews")}</p>}
          <ul className="lines">
            {data.reviews.map((r, i) => (
              <li key={i}>
                <div>
                  <b><bdi>{r.memberName}</bdi></b>
                  {r.text && <span dir="auto">{r.text}</span>}
                  <Link href={`/studio/${r.spaceSlug}`}>{r.spaceName}</Link>
                </div>
                <span className="star" role="img" aria-label={ts("stars", { n: Math.round(r.rating) })}>
                  {"★".repeat(Math.round(r.rating))}
                  <i>{"★".repeat(5 - Math.round(r.rating))}</i>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
