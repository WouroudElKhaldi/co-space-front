"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useMe } from "@/features/account/components/use-me";
import { ModeSwitch } from "@/features/account/components/mode-switch";
import { ViewingSpace } from "@/features/admin/components/viewing";
import { Bell } from "@/features/notifications/components/bell";
import { type Access, may } from "@/features/team/types";
import { signOut } from "@/lib/auth-client";
import { Wordmark } from "./wordmark";
import "@/styles/dash.css";
import "@/styles/studio.css";

type Mine = { slug: string; name: string; status: string; access?: Access };
type Item = { href: string; label: string; icon: IconName; match?: (p: string) => boolean; sub?: Item[] };
type Group = { title: string; items: Item[] };

/** The frame of the owner studio and the admin desk: a side menu, a top bar, and the page. On a phone the menu opens from a button. */
export function DashShell({ kind, admin, hosting, children }: { kind: "studio" | "admin"; /** Admins keep the admin menu everywhere; while hosting, their studio is listed below it. */ admin: boolean; hosting: boolean; children: React.ReactNode }) {
  const t = useTranslations("dash");
  const locale = useLocale();
  const path = usePathname();
  const router = useRouter();
  const me = useMe(true);
  const other = me ? (me.mode === "hosting" ? "booking" : "hosting") : null;
  const drawer = useRef<HTMLDialogElement>(null);
  const [spaces, setSpaces] = useState<Mine[]>([]);
  const [mine, setMine] = useState<string[] | null>(null);
  // An admin inside a space that is not theirs gets a bar with the way back.
  const slug = kind === "studio" ? path.match(/^\/studio\/([^/]+)/)?.[1] : undefined;
  const visiting = me?.role === "admin" && mine && slug && slug !== "new" && !mine.includes(slug) ? slug : null;

  useEffect(() => {
    if (kind !== "studio" && !hosting) return;
    let live = true;
    fetch("/api/v1/me/spaces")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items: Mine[] } | null) => live && d && (setSpaces(d.items.filter((s) => s.status === "approved")), setMine(d.items.map((s) => s.slug))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [kind, hosting]);

  // The space you are in opens to show its own pages.
  const spaceItem = (s: Mine): Item => {
    const href = `/studio/${s.slug}`;
    const sub: Item[] = [{ href: `${href}/team`, label: t("team"), icon: "user" }];
    if (may(s.access, "ai.connect")) sub.push({ href: `${href}/ai`, label: t("ai"), icon: "chat" });
    return { href, label: s.name, icon: "place", match: (p) => p === href || p === `${href}/setup`, sub: path === href || path.startsWith(`${href}/`) ? sub : undefined };
  };
  const studio = !admin || hosting;
  const groups: Group[] = [
    ...(admin
      ? [
          {
            title: t("admin"),
            items: [
              { href: "/admin", label: t("desk"), icon: "grid", match: (p) => p === "/admin" },
              { href: "/admin/people", label: t("people"), icon: "user" },
              { href: "/admin/settings", label: t("settings"), icon: "sliders" },
              { href: "/admin/ai", label: t("ai"), icon: "chat" },
            ],
          } satisfies Group,
        ]
      : []),
    ...(studio
      ? [
          {
            title: admin ? t("studio") : t("manage"),
            items: [
              { href: "/studio", label: t("overview"), icon: "grid", match: (p) => p === "/studio" },
              { href: "/studio/new", label: t("newSpace"), icon: "plus" },
            ],
          } satisfies Group,
        ]
      : []),
    ...(studio && spaces.length ? [{ title: t("yourSpaces"), items: spaces.map(spaceItem) }] : []),
    {
      title: t("you"),
      items: [
        { href: "/bookings", label: t("bookings"), icon: "ticket" },
        { href: "/notifications", label: t("notices"), icon: "bell" },
        { href: "/account", label: t("account"), icon: "user" },
      ],
    },
  ];
  const on = (i: Item) => (i.match ? i.match(path) : path === i.href || path.startsWith(`${i.href}/`));
  const all = groups.flatMap((g) => g.items.flatMap((i) => [i, ...(i.sub ?? [])]));
  const here = all.filter(on).at(-1);
  // The phone's bottom bar: the two main pages of this area, then the person's own. Everything else is under "More".
  const tabs = [all[0]!, !admin && spaces.length ? groups[1]!.items[0]! : all[1]!, ...groups.at(-1)!.items.filter((i) => i.href !== "/notifications")];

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
    <nav className="menu-nav" aria-label={t(kind)}>
      {groups.map((g, k) => (
        <div key={k} className="g">
          <p className="dh">{g.title}</p>
          {g.items
            .flatMap((i) => [{ i, deep: false }, ...(i.sub ?? []).map((x) => ({ i: x, deep: true }))])
            .map(({ i, deep }) => (
              <Link key={i.href} className={deep ? "deep" : undefined} href={i.href} aria-current={on(i) ? "page" : undefined} onClick={() => drawer.current?.close()}>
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
      <aside style={{ viewTransitionName: "dash-side" }}>
        <Link className="logo" href="/" aria-label="CoSpace">
          <Wordmark />
        </Link>
        {menu}
      </aside>
      <div className="dm">
        <header className="topbar" style={{ viewTransitionName: "dash-top" }}>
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
          {other && !visiting && <ModeSwitch to={other} className="ms" />}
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
        <div className="dc">
          {visiting && <ViewingSpace key={visiting} slug={visiting} />}
          {children}
        </div>
      </div>
      <nav className="tabbar" style={{ viewTransitionName: "dash-tabs" }} aria-label={t("menu")}>
        {tabs.map((i) => (
          <Link key={i.href} href={i.href} aria-current={on(i) ? "page" : undefined}>
            <Icon name={i.icon} />
            <span>{i.label}</span>
          </Link>
        ))}
        <button type="button" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
          <Icon name="menu" />
          <span>{t("more")}</span>
        </button>
      </nav>
      <dialog className="drawer" ref={drawer} aria-label={t(kind)} onClick={(e) => e.target === drawer.current && drawer.current.close()}>
        <div className="head">
          <Wordmark />
          <button type="button" onClick={() => drawer.current?.close()} aria-label={t("close")}>
            ×
          </button>
        </div>
        {menu}
        <div className="foot">
          {other && <ModeSwitch to={other} icon />}
          <Link href="/" onClick={() => drawer.current?.close()}>
            <Icon name="external" />
            {t("viewSite")}
          </Link>
          <button type="button" onClick={() => void leave()}>
            <Icon name="out" className="flip" />
            {t("signOut")}
          </button>
        </div>
      </dialog>
    </div>
  );
}
