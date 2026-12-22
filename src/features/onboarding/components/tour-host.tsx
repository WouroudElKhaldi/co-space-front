"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSession } from "@/lib/auth-client";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import "@/styles/tour.css";
import { pick, STEPS, tourAction, type Onboarding, type Step } from "../content";

type Box = { top: number; left: number; width: number; height: number };
const HIDDEN_ON = ["/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/welcome"];
const PAD = 8;
const GAP = 16;
/** The sticky top bar, plus a little air. */
const BAR = 80;

/** Where a step lives, once the owner's first space is known. */
function target(step: Step, slug: string | null) {
  if (step.page === "any") return null;
  const [path, hash] = step.page.split("#");
  if (path!.includes("[slug]")) return slug ? { path: path!.replace("[slug]", slug), hash: hash ? `#${hash}` : "" } : undefined;
  return { path: path!, hash: "" };
}

/** The wait only runs once the page is there and has its data, so a slow connection never makes the tour jump over a part. */
const whenFound = (anchor: string, wait: number, page?: string) =>
  new Promise<Element | null>((resolve) => {
    const giveUp = Date.now() + 25000;
    let start = Date.now();
    const look = () => {
      if (/^plan-(room|size)/.test(anchor)) dispatchEvent(new Event("tour:select-room"));
      const el = document.querySelector(`[data-tour="${anchor}"]`);
      if (el && (el as HTMLElement).getClientRects().length) return resolve(el);
      const loading = (page && !location.pathname.endsWith(page)) || document.querySelector("main .wait, main [aria-busy=true]");
      if (loading && Date.now() < giveUp) start = Date.now();
      if (Date.now() - start > wait) return resolve(null);
      setTimeout(look, 150);
    };
    look();
  });

/** The owner's Help button and the spotlight tour that walks through every part of the studio. */
export function TourHost() {
  const t = useTranslations("tour");
  const locale = useLocale();
  const router = useRouter();
  const path = usePathname();
  const { data } = useSession();
  const user = data?.user;
  const [info, setInfo] = useState<Onboarding | null>(null);
  const [slug, setSlug] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const dir = useRef(1);
  const closed = useRef(false);
  const seen = useRef(new Set<string>());
  const onPage = useRef<string | null>(null);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) return;
    let live = true;
    void Promise.all([fetch("/api/v1/me/onboarding").then((r) => (r.ok ? r.json() : null)), fetch("/api/v1/me/spaces").then((r) => (r.ok ? r.json() : null))]).then(([ob, sp]) => {
      if (!live) return;
      setInfo(ob as Onboarding | null);
      const items = ((sp as { items?: { slug: string; status: string }[] } | null)?.items ?? []);
      setSlug((items.find((s) => s.status === "approved") ?? items[0])?.slug ?? null);
    });
    return () => {
      live = false;
    };
  }, [user]);

  const begin = useCallback((from = 0) => {
    dir.current = 1;
    closed.current = false;
    seen.current.clear();
    setMenu(false);
    void tourAction("start", { step: from });
    setAt(from);
  }, []);
  // The welcome screen sends people here with ?tour=1.
  useEffect(() => {
    if (!info?.isOwner || new URLSearchParams(location.search).get("tour") !== "1") return;
    history.replaceState(null, "", location.pathname + location.hash);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- starting is a reaction to arriving with ?tour=1
    begin(0);
  }, [info, begin, path]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new page means the old spotlight no longer points at anything
    setBox(null);
  }, [path]);

  const close = useCallback((how: "skip" | "finish") => {
    closed.current = true;
    setAt(null);
    setBox(null);
    void tourAction(how);
  }, []);
  const go = useCallback((n: number) => {
    if (n >= STEPS.length) return close("finish");
    if (n < 0) return;
    setBox(null);
    setAt(n);
  }, [close]);

  // Take the owner to the step's page, wait for the part to appear, then light it up. A part that is not there is skipped.
  useEffect(() => {
    if (at === null) return;
    let live = true;
    const step = STEPS[at]!;
    const dest = target(step, slug);
    // A step that is not on the page is passed over; walking back past the first one turns around.
    const skip = () => {
      if (!live) return;
      if (at + dir.current < 0) dir.current = 1;
      go(at + dir.current);
    };
    if (dest === undefined) {
      skip();
      return;
    }
    if (dest) {
      if (path !== dest.path) router.push(dest.path + dest.hash);
      else if ((location.hash || "") !== dest.hash) {
        history.replaceState(null, "", location.pathname + location.search + dest.hash);
        dispatchEvent(new Event("hashchange"));
      }
    }
    void whenFound(step.anchor, onPage.current === (dest?.path ?? path) ? 2000 : 5000, dest?.path).then((el) => {
      if (!live) return;
      if (!el) {
        skip();
        return;
      }
      // This page has shown a part, so its data is in: a later part that is missing here is skipped sooner.
      onPage.current = dest?.path ?? path;
      // The part goes high on a phone (the card takes the bottom). On a desktop it goes a little above the middle,
      // or right under the top bar when the card only fits below it that way.
      const r = el.getBoundingClientRect();
      const room = (card.current?.offsetHeight ?? 260) + GAP * 2 + PAD;
      const middle = Math.min(innerHeight * 0.3, Math.max(96, (innerHeight - r.height) / 2));
      const lift = innerWidth < 700 ? BAR : Math.max(BAR, Math.min(middle, innerHeight - r.height - room));
      scrollTo({ top: Math.max(0, r.top + scrollY - lift), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      place(el);
      if (closed.current) return;
      if (!seen.current.has(step.section)) {
        seen.current.add(step.section);
        void tourAction("section", { section: step.section });
      }
      void tourAction("step", { step: at });
    });
    const place = (el: Element) => {
      const measure = () => {
        const r = el.getBoundingClientRect();
        setBox({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
      };
      measure();
      addEventListener("resize", measure);
      addEventListener("scroll", measure, true);
      cleanup = () => {
        removeEventListener("resize", measure);
        removeEventListener("scroll", measure, true);
      };
    };
    let cleanup = () => {};
    return () => {
      live = false;
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the step, not the path, drives the walk
  }, [at, slug]);

  useEffect(() => {
    if (at === null) return;
    card.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      // Arrow keys belong to the field while someone is typing in one.
      if (e.key !== "Escape" && (e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "Escape") close("skip");
      if (e.key === "ArrowRight") (dir.current = 1, go(at + 1));
      if (e.key === "ArrowLeft") (dir.current = -1, go(at - 1));
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [at, box, go, close]);

  // Put the card where it can be read in full and does not cover the part it explains.
  useLayoutEffect(() => {
    const c = card.current;
    if (!c || !box) return;
    const vw = innerWidth;
    const vh = innerHeight;
    const h = c.offsetHeight;
    const w = c.offsetWidth;
    if (vw < 700) {
      // The bottom of the screen, unless the part sits there and the top is free.
      const covered = (top: number) => Math.max(0, Math.min(top + h, box.top + box.height) - Math.max(top, box.top));
      c.toggleAttribute("data-up", covered(12) < covered(vh - h - 12));
      c.style.top = c.style.left = "";
      return;
    }
    const gap = GAP;
    const clampX = (x: number) => Math.min(Math.max(12, x), vw - w - 12);
    const clampY = (y: number) => Math.min(Math.max(12, y), vh - h - 12);
    const tries = [
      { top: box.top + box.height + gap, left: clampX(box.left) },
      { top: box.top - gap - h, left: clampX(box.left) },
      { top: clampY(box.top), left: box.left + box.width + gap },
      { top: clampY(box.top), left: box.left - gap - w },
    ];
    const fits = (t: { top: number; left: number }) =>
      t.top >= 12 && t.left >= 12 && t.top + h <= vh - 12 && t.left + w <= vw - 12 && (t.top >= box.top + box.height || t.top + h <= box.top || t.left >= box.left + box.width || t.left + w <= box.left);
    const spot = tries.find(fits) ?? { top: clampY(vh - h - 12), left: clampX(vw - w - 12) };
    c.style.translate = "none";
    c.style.top = `${spot.top}px`;
    c.style.left = `${spot.left}px`;
  }, [box, at]);

  if (!user || !info?.isOwner || HIDDEN_ON.includes(path)) return null;
  const step = at === null ? null : STEPS[at]!;
  return (
    <>
      {(step === null || step.anchor === "help-button") && (
      <div className="help">
        <button type="button" data-tour="help-button" className="helpbtn" aria-label={t("help")} aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
          <span aria-hidden="true">?</span>
          <b>{t("help")}</b>
        </button>
        {menu && (
          <div className="helpmenu" role="menu">
            <button role="menuitem" onClick={() => begin(0)}>{t("takeTour")}</button>
            <Link role="menuitem" href="/welcome" onClick={() => setMenu(false)}>{t("welcomeAgain")}</Link>
          </div>
        )}
      </div>
      )}
      {step && (
        <div className="tour" role="dialog" aria-modal="false" aria-label={t("tour")}>
          {box && (
            <>
              <div className="spot" key={`s${step.id}`} style={{ top: box.top, left: box.left, width: box.width, height: box.height }} />
              <div className="ring" key={`r${step.id}`} style={{ top: box.top, left: box.left, width: box.width, height: box.height }} />
            </>
          )}
          {!box && <div className="tourveil" />}
          <div className="tourcard" ref={card} key={step.id} tabIndex={-1} aria-labelledby="tour-title" aria-describedby="tour-text">
            <p className="tcount">{t("step", { n: (at ?? 0) + 1, total: STEPS.length })}</p>
            <div className="tbar" aria-hidden="true"><i style={{ width: `${(((at ?? 0) + 1) / STEPS.length) * 100}%` }} /></div>
            <h3 id="tour-title">{pick(locale, step.titleEn, step.titleAr)}</h3>
            <p id="tour-text">{pick(locale, step.bodyEn, step.bodyAr)}</p>
            {step.tip && <p className="ttip"><b>{t("tip")}</b> {pick(locale, step.tip.en, step.tip.ar)}</p>}
            <div className="tbtns">
              <button className="btn soft" disabled={(at ?? 0) === 0} onClick={() => (dir.current = -1, go((at ?? 0) - 1))}>{t("back")}</button>
              <button className="btn" data-next onClick={() => (dir.current = 1, go((at ?? 0) + 1))}>{(at ?? 0) + 1 >= STEPS.length ? t("finish") : t("next")}</button>
              <button className="tskip" onClick={() => close("skip")}>{t("skip")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
