"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { ROOM_PHOTO, SITE_PHOTO } from "@/content/photos";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useMe } from "@/features/account/components/use-me";
import { ModeSwitch } from "@/features/account/components/mode-switch";
import { Bell } from "@/features/notifications/components/bell";
import { signOut, useSession } from "@/lib/auth-client";
import { Wordmark } from "./wordmark";

const PAGES = [
  { href: "/spaces", key: "spaces", photo: ROOM_PHOTO.open },
  { href: "/events", key: "events", photo: SITE_PHOTO.eventsHall },
  { href: "/owners", key: "owners", photo: SITE_PHOTO.ownersLoft },
  { href: "/about", key: "about", photo: SITE_PHOTO.aboutLaughing },
  { href: "/contact", key: "contact", photo: SITE_PHOTO.contact },
] as const;

/** Your own pages in the menu; `who` limits one to people who run a space, or to admins. */
const MINE: { href: string; key: "bookings" | "studio" | "admin" | "account" | "bell"; icon: IconName; who?: "studio" | "admin" }[] = [
  { href: "/studio", key: "studio", icon: "grid", who: "studio" },
  { href: "/admin", key: "admin", icon: "sliders", who: "admin" },
  { href: "/bookings", key: "bookings", icon: "ticket" },
  { href: "/account", key: "account", icon: "user" },
  { href: "/notifications", key: "bell", icon: "bell" },
];

export function SiteHeader() {
  const t = useTranslations("nav");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const user = session?.user;
  const me = useMe(Boolean(user));
  const studio = me?.mode === "hosting";
  const other = me ? (studio ? "booking" : "hosting") : null;
  const leave = async () => {
    menu.current?.close();
    await signOut();
    router.refresh();
  };
  const menu = useRef<HTMLDialogElement>(null);
  const [shot, setShot] = useState(0);
  // The photos are only fetched once the menu has been opened.
  const [seen, setSeen] = useState(false);
  const shut = () => menu.current?.close();
  const initial = (me?.name ?? "").trim().charAt(0).toUpperCase() || "·";

  const current = (href: string) => (pathname === href || pathname.startsWith(`${href}/`) ? "page" : undefined);
  const switchLanguage = () => {
    menu.current?.close();
    router.replace(`${pathname}${window.location.search}`, { locale: locale === "ar" ? "en" : "ar" });
  };
  const switchTheme = () => {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try {
      localStorage.setItem("cs-theme", next);
    } catch {
      /* private mode: the choice just lasts until the page closes */
    }
  };

  return (
    <>
      <header className="top" style={{ viewTransitionName: "site-header" }}>
        <nav aria-label={t("main")}>
          {PAGES.map((p) => (
            <Link key={p.href} className="w" href={p.href} aria-current={current(p.href)}>
              {t(p.key)}
            </Link>
          ))}
        </nav>
        <Link className="logo" href="/" aria-label="CoSpace">
          <Wordmark />
        </Link>
        <div className="acts">
          {user && <Link className="w acc" href="/bookings" aria-current={current("/bookings")}>{t("bookings")}</Link>}
          {studio && <Link className="w acc" href="/studio" aria-current={current("/studio")}>{t("studio")}</Link>}
          {me?.role === "admin" && <Link className="w acc" href="/admin" aria-current={current("/admin")}>{t("admin")}</Link>}
          {other && <ModeSwitch to={other} className="sw" />}
          {user && <Bell />}
          {user && <Link className="avatar" href="/account" aria-label={t("account")} aria-current={current("/account")} data-tour="account-link">{initial}</Link>}
          <button type="button" className="theme" onClick={switchTheme} aria-label={t("theme")}>
            <Icon name="moon" className="t-moon" />
            <Icon name="sun" className="t-sun" />
          </button>
          <button type="button" className="lang" onClick={switchLanguage} lang={locale === "ar" ? "en" : "ar"}>
            {t("otherLanguage")}
          </button>
          {user ? (
            <button type="button" className="go" onClick={leave}>
              {t("signOut")}
            </button>
          ) : (
            <Link className="go" href="/sign-in">
              {t("signIn")}
            </Link>
          )}
          <button type="button" className="bg" onClick={() => (setSeen(true), menu.current?.showModal())} aria-label={t("menu")}>
            <Icon name="menu" />
          </button>
        </div>
      </header>

      <dialog className="menu" ref={menu} aria-label={t("menu")}>
        <div className="in">
          <div className="r">
            <Link className="logo" href="/" aria-label="CoSpace" onClick={shut}>
              <Wordmark />
            </Link>
            <button type="button" className="x" onClick={shut} aria-label={t("close")}>
              <Icon name="plus" />
            </button>
          </div>
          <div className="cols">
            <nav className="go" aria-label={t("main")}>
              {PAGES.map((p, i) => (
                <Link key={p.href} href={p.href} aria-current={current(p.href)} onClick={shut} onMouseEnter={() => setShot(i)} onFocus={() => setShot(i)}>
                  <b>{t(p.key)}</b>
                  <small>{t(`blurb.${p.key}`)}</small>
                  <Icon name="arrow" flip />
                </Link>
              ))}
            </nav>
            {user && (
              <div className="mine">
                <p className="who">
                  <span className="avatar" aria-hidden="true">
                    {initial}
                  </span>
                  <span>
                    <b>{me?.name ?? user.name}</b>
                    <small>
                      <bdi>{user.email}</bdi>
                    </small>
                  </span>
                </p>
                <nav aria-label={t("account")}>
                  {MINE.filter((m) => !m.who || (m.who === "studio" ? studio : me?.role === "admin")).map((m) => (
                    <Link key={m.href} href={m.href} aria-current={current(m.href)} onClick={shut}>
                      <Icon name={m.icon} />
                      {t(m.key)}
                    </Link>
                  ))}
                  {other && <ModeSwitch to={other} icon onDone={shut} />}
                  <button type="button" onClick={leave}>
                    <Icon name="out" flip />
                    {t("signOut")}
                  </button>
                </nav>
              </div>
            )}
          </div>
          <div className="ft">
            {!user && (
              <Link className="hot" href="/sign-in" onClick={shut}>
                {t("signIn")}
              </Link>
            )}
            <button type="button" onClick={switchLanguage} lang={locale === "ar" ? "en" : "ar"}>
              {t("otherLanguageLong")}
            </button>
            <button type="button" onClick={switchTheme}>
              <Icon name="moon" />
              {t("themeShort")}
            </button>
            <a className="mail" href="mailto:hello@cospace.example">
              hello@cospace.example
            </a>
          </div>
        </div>
        <div className="shot" aria-hidden="true">
          {seen && PAGES.map((p, i) => <Photo key={p.href} src={p.photo} className={i === shot ? "on" : ""} sizes="40vw" />)}
        </div>
      </dialog>
    </>
  );
}
