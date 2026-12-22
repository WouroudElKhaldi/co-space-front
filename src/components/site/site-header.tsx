"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef } from "react";
import { Icon } from "@/components/ui/icon";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useMe } from "@/features/account/components/use-me";
import { Bell } from "@/features/notifications/components/bell";
import { signOut, useSession } from "@/lib/auth-client";
import { Wordmark } from "./wordmark";

const PAGES = [
  { href: "/spaces", key: "spaces" },
  { href: "/events", key: "events" },
  { href: "/owners", key: "owners" },
  { href: "/about", key: "about" },
  { href: "/contact", key: "contact" },
] as const;

export function SiteHeader() {
  const t = useTranslations("nav");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const user = session?.user;
  const me = useMe(Boolean(user));
  const studio = me?.role === "owner" || me?.role === "admin";
  const leave = async () => {
    menu.current?.close();
    await signOut();
    router.refresh();
  };
  const menu = useRef<HTMLDialogElement>(null);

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
          {user && <Bell />}
          {user && <Link className="avatar" href="/account" aria-label={t("account")} aria-current={current("/account")} data-tour="account-link">{(me?.name ?? "").trim().charAt(0).toUpperCase() || "·"}</Link>}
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
          <button type="button" className="bg" onClick={() => menu.current?.showModal()} aria-label={t("menu")}>
            <Icon name="menu" />
          </button>
        </div>
      </header>

      <dialog className="menu" ref={menu} aria-label={t("menu")}>
        <div className="r">
          <span className="logo">
            <Wordmark />
          </span>
          <button type="button" className="x" onClick={() => menu.current?.close()} aria-label={t("close")}>
            ×
          </button>
        </div>
        <div>
          {PAGES.map((p) => (
            <Link key={p.href} className="l" href={p.href} aria-current={current(p.href)} onClick={() => menu.current?.close()}>
              {t(p.key)}
            </Link>
          ))}
          {user && (
            <>
              <Link className="l" href="/bookings" aria-current={current("/bookings")} onClick={() => menu.current?.close()}>{t("bookings")}</Link>
              <Link className="l" href="/studio" aria-current={current("/studio")} onClick={() => menu.current?.close()}>{t("studio")}</Link>
              {me?.role === "admin" && <Link className="l" href="/admin" aria-current={current("/admin")} onClick={() => menu.current?.close()}>{t("admin")}</Link>}
              <Link className="l" href="/account" aria-current={current("/account")} onClick={() => menu.current?.close()}>{t("account")}</Link>
              <Link className="l" href="/notifications" aria-current={current("/notifications")} onClick={() => menu.current?.close()}>{t("bell")}</Link>
            </>
          )}
          {user ? (
            <button type="button" className="l" onClick={leave}>
              {t("signOut")}
            </button>
          ) : (
            <Link className="l" href="/sign-in" onClick={() => menu.current?.close()}>
              {t("signIn")}
            </Link>
          )}
          <button type="button" className="btn" style={{ marginTop: "1.25rem" }} onClick={switchLanguage} lang={locale === "ar" ? "en" : "ar"}>
            {t("otherLanguageLong")}
          </button>
        </div>
      </dialog>
    </>
  );
}
