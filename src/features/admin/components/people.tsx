"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { usePaged } from "@/components/ui/use-paged";
import { Link } from "@/i18n/navigation";

type Kind = "owners" | "members";
type Person = { id: string; name: string; email: string; emailVerified: boolean; role: "member" | "owner" | "admin"; createdAt: string; bookings: number; spaces: { slug: string; name: string; status: "pending" | "approved" | "rejected" | "archived" }[] };

/** Everyone on the site: the owners with their spaces, and the people who book. An owner's name opens their dashboard. */
export function People() {
  const t = useTranslations("admin.people");
  const ts = useTranslations("admin.spaces.status");
  const locale = useLocale();
  const [kind, setKind] = useState<Kind>("owners");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  // Ask once the typing pauses, not on every letter.
  useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(id);
  }, [text]);
  const { items, more, failed, loadMore } = usePaged<Person>(`/api/v1/admin/people?kind=${kind}&q=${encodeURIComponent(q)}`, { next: "/admin/people", homeOn404: true });
  const joined = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

  return (
    <section className="block" aria-label={t("title")}>
      <div className="tabs" role="tablist" aria-label={t("title")}>
        {(["owners", "members"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>{t(k)}</button>
        ))}
      </div>
      <input className="find" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("search")} aria-label={t("search")} maxLength={100} />
      {failed && <p className="note bad" role="alert">{t("failed")}</p>}
      {!items && !failed && <p className="note" aria-busy="true">{t("loading")}</p>}
      {items?.length === 0 && <p className="none card">{q ? t("noMatch") : t("empty")}</p>}
      {items && items.length > 0 && (
        <div className="sheet">
          <table>
            <thead>
              <tr>
                <th scope="col">{t("person")}</th>
                {kind === "owners" && <th scope="col">{t("spaces")}</th>}
                <th scope="col" className="wide end">{t("bookings")}</th>
                <th scope="col" className="wide">{t("joined")}</th>
                {kind === "owners" && <th scope="col"><span className="sr-only">{t("open")}</span></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div className="who">
                      <span className="thumb"><Icon name="user" /></span>
                      <div>
                        {kind === "owners" ? <Link href={`/admin/people/${p.id}`}><bdi>{p.name}</bdi></Link> : <b><bdi>{p.name}</bdi></b>}
                        <span><bdi>{p.email}</bdi></span>
                        {(p.role === "admin" || !p.emailVerified) && <span>{[p.role === "admin" && t("admin"), !p.emailVerified && t("unverified")].filter(Boolean).join(" · ")}</span>}
                      </div>
                    </div>
                  </td>
                  {kind === "owners" && (
                    <td>
                      <ul className="has">
                        {p.spaces.length === 0 && <li>{t("noSpaces")}</li>}
                        {p.spaces.map((x) => (
                          <li key={x.slug}>
                            <Link href={`/studio/${x.slug}`}><bdi>{x.name}</bdi></Link>
                            {x.status !== "approved" && <span className={`st ${x.status}`}>{ts(x.status)}</span>}
                          </li>
                        ))}
                      </ul>
                    </td>
                  )}
                  <td className="wide end"><span className="num">{p.bookings}</span></td>
                  <td className="wide">{joined(p.createdAt)}</td>
                  {kind === "owners" && <td className="end"><Link className="btn soft" href={`/admin/people/${p.id}`}>{t("open")}</Link></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {more && <button className="btn soft" onClick={() => void loadMore()}>{t("more")}</button>}
    </section>
  );
}
