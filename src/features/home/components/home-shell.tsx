"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { Room, RoomTag } from "@/components/room-3d/room";
import { DESKS } from "@/components/room-3d/desks";
import { Icon } from "@/components/ui/icon";
import { useTheme } from "@/components/ui/use-theme";
import { Link, useRouter } from "@/i18n/navigation";

/** The hours each desk is taken, by desk number: from, until. The room fills up as the day goes on. */
const BUSY: Record<number, [number, number]> = { 1: [8, 17], 2: [9.2, 19], 3: [12.5, 18], 5: [9.7, 16], 6: [8.4, 15], 7: [9.4, 20.5], 8: [13.5, 19], 9: [8.6, 21.4], 10: [9.8, 14.8], 11: [12, 20.4], 12: [8.5, 21.8], 14: [9.9, 13.8], 15: [13, 21.3] };
const FIRST_DESK = 4;
const SAYS = 7;
const CITIES = ["beirut", "tripoli", "byblos", "batroun"] as const;
const WHAT = [
  ["", "any"],
  ["open", "desk"],
  ["lounge", "lounge"],
  ["pod", "pod"],
  ["meeting", "meeting"],
  ["event", "event"],
] as const;

const lerp = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, Math.max(0, k));
const smooth = (k: number) => ((k = Math.min(1, Math.max(0, k))), k * k * (3 - 2 * k));
const clock = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${h % 1 ? "30" : "00"}`;

/** A phone, or any screen taller than it is wide, gets the portrait scene. */
const isTall = () => innerWidth / innerHeight <= 1.15;

/** Whether this device should be given the 3D room at all: not on data saver, slow links, small memory or software drawing. */
function can3d() {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number };
  if (nav.connection?.saveData || /2g|3g/.test(nav.connection?.effectiveType ?? "")) return false;
  if ((nav.deviceMemory ?? 8) < 2) return false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return !/swiftshader|llvmpipe|basic render|software/i.test(name);
  } catch {
    return false;
  }
}

/**
 * The top of the home page: a room that changes with the hour as you scroll, three lines of copy on top,
 * and everything below it (passed as children). Devices that cannot draw the room get two still pictures.
 */
export function HomeShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("home");
  const tp = useTranslations("plan");
  const tc = useTranslations("cities");
  const locale = useLocale();
  const theme = useTheme();
  const router = useRouter();

  const story = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const room = useRef<Room | null>(null);
  const tags = useRef<RoomTag[]>([]);
  const talk = useRef<HTMLDivElement>(null);
  const talkTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [tall, setTall] = useState(false);
  const [hour, setHour] = useState(20.5);
  const [step, setStep] = useState(0);
  const [over, setOver] = useState(true);
  const [on, setOn] = useState(false);
  const [city, setCity] = useState("");
  const [what, setWhat] = useState("");
  const textsRef = useRef<{ free: (id: number) => string; coffee: string; says: string[]; cat: string }>({ free: () => "", coffee: "", says: [], cat: "" });

  useEffect(() => {
    textsRef.current = {
      free: (id) => t("deskFree", { id }),
      coffee: t("coffee"),
      says: Array.from({ length: SAYS }, (_, i) => t(`says.${i}`)),
      cat: t("cat"),
    };
  }, [t]);

  // One pass of the scroll: how far down the story we are decides the hour, the camera and the line of copy shown.
  useEffect(() => {
    const el = story.current;
    if (!el) return;
    const frame = () => {
      const p = Math.min(1, Math.max(0, scrollY / Math.max(1, el.offsetHeight - innerHeight)));
      const portrait = isTall();
      const far = Math.max(1, 1.62 / (innerWidth / innerHeight));
      const rtl = locale === "ar" ? -1 : 1;
      const dark = theme === "dark";
      const a = smooth((p - 0.14) / 0.26);
      const b = smooth((p - 0.6) / 0.26);
      // It is always evening here: the lamps are on, and it gets later as you scroll.
      const h = lerp(20.6, 22, p * 1.15);
      const crowd = lerp(17, 21.6, p);
      const n = p < 0.13 ? 0 : p < 0.6 ? 1 : 2;
      setTall(portrait);
      setHour(Math.round(h * 2) / 2);
      setStep(n);
      setOver(scrollY < el.offsetHeight - 80);
      tags.current.forEach((tag, i) => tag.node.style.setProperty("--o", n < 2 && (!portrait || !i) ? "1" : "0"));

      const r = room.current;
      if (!r) return;
      r.dark(dark);
      r.hour(h);
      r.occupy((id) => Boolean(BUSY[id]) && crowd >= BUSY[id]![0] && crowd < BUSY[id]![1]);
      // A squarer portrait screen (a tablet) needs the room further away, so it stays under the words.
      const back = 1 + Math.max(0, innerWidth / innerHeight - 0.6) * 1.1;
      const A = portrait ? { az: 0.66, pol: 0.97, r: 25 * back, x: 0, y: 0.4, z: 0, sx: 0, sy: 0.42 } : { az: 0.66, pol: 0.98, r: 31 * far, x: 0, y: 0.6, z: 0, sx: 0.6 * rtl, sy: 0 };
      const B = portrait ? { az: 0.4, pol: 1.06, r: 14, x: -0.6, y: 0.8, z: -1.4, sx: 0, sy: -0.3 } : { az: 0.36, pol: 1.12, r: 13.5, x: -0.8, y: 0.9, z: -1.2, sx: 0.36 * rtl, sy: -0.04 };
      const D = portrait ? { az: 0.95, pol: 1.08, r: 21 * back, x: -1, y: 0.8, z: 0.5, sx: 0, sy: 0.42 } : { az: 0.98, pol: 1.12, r: 21, x: -1, y: 0.9, z: 0.3, sx: 0.48 * rtl, sy: 0 };
      const v = {} as Record<keyof typeof A, number>;
      for (const k of Object.keys(A) as (keyof typeof A)[]) v[k] = lerp(lerp(A[k], B[k], a), D[k], b);
      r.view(v);
    };
    frame();
    addEventListener("scroll", frame, { passive: true });
    addEventListener("resize", frame);
    return () => {
      removeEventListener("scroll", frame);
      removeEventListener("resize", frame);
    };
  }, [locale, theme]);

  // The room loads when the browser is idle, and only where the device can draw it and the connection is quick enough.
  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    let gone = false;
    const start = async () => {
      if (!can3d()) return;
      const { createRoom } = await import("@/components/room-3d/room");
      if (gone) return;
      const say = (text: string, at: [number, number, number]) => {
        const bubble = talk.current;
        if (!bubble || !room.current) return;
        bubble.textContent = text;
        bubble.hidden = false;
        room.current.tags = [...tags.current, { node: bubble, at }];
        clearTimeout(talkTimer.current);
        talkTimer.current = setTimeout(() => {
          bubble.hidden = true;
          if (room.current) room.current.tags = tags.current;
        }, 3800);
      };
      const tell = (id: number) => {
        const d = DESKS.find((x) => x.id === id);
        if (!d || tags.current.length < 2) return;
        tags.current[0]!.at = [d.x, 1.7, d.z];
        tags.current[0]!.node.textContent = textsRef.current.free(id);
        tags.current[1]!.node.textContent = textsRef.current.coffee;
      };
      const r = createRoom(box, {
        onBg: (colour, light) => {
          story.current?.style.setProperty("--stage", colour);
          const ink = light ? "#2a0e19" : "#fff1e6";
          story.current?.style.setProperty("--on", ink);
        },
        onReady: () => setOn(true),
        onPick: (id) => {
          r?.select(id);
          tell(id);
        },
        onPerson: (id, at) => say(textsRef.current.says[id % SAYS] ?? "", at),
        onCat: (at) => say(textsRef.current.cat, at),
      });
      if (!r) return;
      room.current = r;
      for (const at of [[1.9, 1.7, -4.05], [-5.55, 2.1, 0.55]] as [number, number, number][]) {
        const node = document.createElement("div");
        node.className = "tag";
        box.append(node);
        tags.current.push({ node, at, id: FIRST_DESK });
      }
      r.tags = tags.current;
      r.select(FIRST_DESK);
      tell(FIRST_DESK);
      dispatchEvent(new Event("scroll"));
    };
    const idle = (window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300))) as (f: () => void, o?: { timeout: number }) => number;
    idle(() => void start(), { timeout: 1500 });
    return () => {
      gone = true;
      clearTimeout(talkTimer.current);
      room.current?.canvas.remove();
      tags.current.forEach((x) => x.node.remove());
      tags.current = [];
      room.current = null;
    };
  }, []);


  return (
    <div className={`${tall ? "tall" : "wide"} ${over ? "over" : ""}`}>
      <section className="story" id="story" ref={story}>
        <div className={`stage ${on ? "on" : ""}`} ref={stage}>
          {/* The picture only shows while the real room is not drawn. */}
          <picture>
            <source media="(max-aspect-ratio: 6/10)" srcSet="/posters/p-night.webp" />
            { }
            <img className="still" alt="" src="/posters/w-night.webp" fetchPriority="high" />
          </picture>

          <div className={`say s1 ${step === 0 ? "on" : "past"}`} inert={step !== 0}>
            <h1 className="xl">{t("hero.title")}</h1>
            <p className="lead">{t("hero.lead")}</p>
            <form
              className="find"
              onSubmit={(e) => {
                e.preventDefault();
                const q = new URLSearchParams();
                if (city) q.set("city", city);
                if (what) q.set("room", what);
                router.push(`/spaces${q.size ? `?${q}` : ""}`);
              }}
            >
              <label>
                {t("find.where")}
                <select value={city} onChange={(e) => setCity(e.target.value)}>
                  <option value="">{tc("all")}</option>
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {tc(c)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("find.what")}
                <select value={what} onChange={(e) => setWhat(e.target.value)}>
                  {WHAT.map(([value, key]) => (
                    <option key={key} value={value}>
                      {value ? tp(`kinds.${value}`) : t("find.any")}
                    </option>
                  ))}
                </select>
              </label>
              <button aria-label={t("find.search")}>
                <Icon name="search" />
              </button>
            </form>
          </div>

          <div className={`say s2 ${step === 1 ? "on" : step > 1 ? "past" : ""}`} inert={step !== 1}>
            <h2 className="md">{t("window.title")}</h2>
            <p className="lead">{t("window.lead")}</p>
          </div>

          <div className={`say s3 ${step === 2 ? "on" : ""}`} inert={step !== 2}>
            <h2 className="lg">{t("lamps.title")}</h2>
            <p className="lead">{t("lamps.lead")}</p>
            <Link className="btn" href="/spaces">
              {t("lamps.cta")}
            </Link>
          </div>

          <div className="tag talk" ref={talk} hidden />
          <div className="clock num" aria-hidden="true">
            {clock(hour)}
          </div>
        </div>
      </section>
      <div className="sheet">{children}</div>
    </div>
  );
}
