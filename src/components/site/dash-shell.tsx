"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useMe } from "@/features/account/components/use-me";
import { Bell } from "@/features/notifications/components/bell";
import { signOut } from "@/lib/auth-client";
import { Wordmark } from "./wordmark";
import "@/styles/dash.css";

type Mine = { slug: string; name: string; status: string };
type Item = { href: string; label: string; icon: IconName; match?: (p: string) => boolean };
type Group = { title?: string; items: Item[] };

/** The frame of the owner studio and the admin desk: a side menu, a top bar, and the page. On a phone the menu opens from a button. */
export function DashShell({ kind, children }: { kind: "studio" | "admin"; children: React.ReactNode }) {
  const t = useTranslations("dash");
  const locale = useLocale();
  const path = usePathname();
  const router = useRouter();
  const me = useMe(true);
  const drawer = useRef<HTMLDialogElement>(null);
  const [spaces, setSpaces] = useState<Mine[]>([]);

  useEffect(() => {
    if (kind !== "studio") return;
    let live = true;
    fetch("/api/v1/me/spaces")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items: Mine[] } | null) => live && d && setSpaces(d.items.filter((s) => s.status === "approved")))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [kind]);

  const groups: Group[] = [
    kind === "studio"
      ? {
          items: [
            { href: "/studio", label: t("overview"), icon: "grid", match: (p) => p === "/studio" },
            { href: "/studio/new", label: t("newSpace"), icon: "plus" },
          ],
        }
      : {
          items: [
            { href: "/admin", label: t("desk"), icon: "grid", match: (p) => p === "/admin" },
            { href: "/admin/settings", label: t("settings"), icon: "sliders" },
          ],
        },
    ...(spaces.length ? [{ title: t("yourSpaces"), items: spaces.map((s): Item => ({ href: `/studio/${s.slug}`, label: s.name, icon: "place" })) }] : []),
    {
      title: t("you"),
      items: [
        { href: "/bookings", label: t("bookings"), icon: "ticket" },
        { href: "/account", label: t("account"), icon: "user" },
      ],
    },
  ];
  const on = (i: Item) => (i.match ? i.match(path) : path === i.href || path.startsWith(`${i.href}/`));
  const here = groups.flatMap((g) => g.items).filter(on).at(-1);

  const switchTheme = () => {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try {
      localStorage.setItem("cs-theme", next);
    } catch {
      /* private mode */
    }
  };
  const leave = async () => {
    await signOut();
    router.replace("/");
    router.refresh();
  };

  const menu = (
    <nav aria-label={t(kind)}>
      {groups.map((g, k) => (
        <div key={k} className="g">
          {g.title && <p className="dh">{g.title}</p>}
          {g.items.map((i) => (
            <Link key={i.href} href={i.href} aria-current={on(i) ? "page" : undefined} onClick={() => drawer.current?.close()}>
              <Icon name={i.icon} />
              <span>{i.label}</span>
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="dash">
      <aside>
        <Link className="logo" href="/" aria-label="CoSpace">
          <Wordmark />
        </Link>
        {menu}
      </aside>
      <div className="dm">
        <header className="bar">
          <button type="button" className="bg" onClick={() => drawer.current?.showModal()} aria-label={t("menu")}>
            <Icon name="menu" />
          </button>
          <p className="crumb">
            <span>{t(kind)}</span>
            {here && (
              <>
                <i aria-hidden="true">/</i>
                <b>{here.label}</b>
              </>
            )}
          </p>
          <Link className="vs" href="/">
            {t("viewSite")}
            <Icon name="external" />
          </Link>
          <Bell />
          <button type="button" className="ic" onClick={switchTheme} aria-label={t("theme")}>
            <Icon name="moon" className="t-moon" />
            <Icon name="sun" className="t-sun" />
          </button>
          <button type="button" className="ic txt" onClick={() => router.replace(`${path}${window.location.search}`, { locale: locale === "ar" ? "en" : "ar" })} lang={locale === "ar" ? "en" : "ar"}>
            {t("otherLanguage")}
          </button>
          <Link className="avatar" href="/account" aria-label={t("account")} data-tour="account-link">
            {(me?.name ?? "").trim().charAt(0).toUpperCase() || "·"}
          </Link>
          <button type="button" className="ic out" onClick={() => void leave()} aria-label={t("signOut")}>
            <Icon name="out" />
          </button>
        </header>
        <div className="dc">{children}</div>
      </div>
      <dialog className="drawer" ref={drawer} aria-label={t(kind)} onClick={(e) => e.target === drawer.current && drawer.current.close()}>
        <div className="top">
          <Wordmark />
          <button type="button" className="ic" onClick={() => drawer.current?.close()} aria-label={t("close")}>
            ×
          </button>
        </div>
        {menu}
      </dialog>
    </div>
  );
}
