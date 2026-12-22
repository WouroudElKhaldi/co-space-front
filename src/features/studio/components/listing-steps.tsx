"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { send } from "@/components/send";
import { Icon } from "@/components/ui/icon";
import { useConfirm } from "@/components/ui/modal";
import { Photo } from "@/components/ui/photo";
import { PlanEditor } from "@/features/owners/components/plan-editor";
import { Link, useRouter } from "@/i18n/navigation";
import { CITIES, CITY_CENTRE, type City, type Listing, LISTING_STEPS, type ListingStep, shrink } from "../listing";
import { PinPicker } from "./pin-picker";

const DAYS = [1, 2, 3, 4, 5, 6, 0] as const;
/** The screens that save as you go, so they have no form of their own. */
const FREE: ListingStep[] = ["photos", "rooms", "publish"];

/**
 * Listing a space one question at a time: a progress bar, one screen, and a way forward. A form screen saves on its
 * own button and moves on; "Save and exit" saves it too, then leaves. Every screen is its own address, so Back and a
 * reload land on it. The same screens edit a space that is already live.
 */
export function ListingSteps({ slug, step }: { slug: string; step: ListingStep }) {
  const t = useTranslations("studio.setup");
  const router = useRouter();
  const [data, setData] = useState<Listing | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const api = `/api/v1/studio/spaces/${slug}`;

  const load = useCallback(async () => {
    const res = await send<Listing>(`/api/v1/studio/spaces/${slug}`);
    if (res.ok) return setData(res.body);
    if (res.status === 401) return router.replace(`/sign-in?next=/studio/${slug}/setup`);
    if (res.status === 404 || res.status === 403) return router.replace("/studio");
    setError(t("loadFailed"));
  }, [slug, router, t]);
  // Asked again on every screen, so the checklist and the photos are always what the server has.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer arrives later, not during the effect
    void load();
  }, [load, step]);

  if (!data) return error ? <p className="note bad" role="alert">{error}</p> : <p className="note">{t("loading")}</p>;

  const steps: readonly ListingStep[] = data.status === "draft" || data.status === "rejected" ? LISTING_STEPS : LISTING_STEPS.filter((s) => s !== "publish");
  const at = Math.max(0, steps.indexOf(step));
  const now = steps[at]!;
  const home = data.status === "approved" ? `/studio/${slug}` : "/studio";
  const href = (i: number) => (steps[i] ? `/studio/${slug}/setup?step=${steps[i]}` : home);
  const form = !FREE.includes(now);

  const save = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    const res = await send(api, "PATCH", body);
    setBusy(false);
    if (!res.ok) {
      leaving.current = false;
      return setError(res.message ?? t("failed"));
    }
    router.push(leaving.current ? home : href(at + 1));
    leaving.current = false;
  };
  const exit = () => {
    const f = content.current?.querySelector("form");
    if (!form || !f) return router.push(home);
    if (!f.reportValidity()) return;
    leaving.current = true;
    f.requestSubmit();
  };

  return (
    <div className={`flow${now === "rooms" ? " wide" : ""}`}>
      <div className="ft">
        <p>{t("step", { n: at + 1, total: steps.length })}</p>
        <button type="button" className="btn soft" onClick={exit}>
          {t("exit")}
        </button>
      </div>
      <div className="prog" role="progressbar" aria-label={t("progress")} aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={at + 1}>
        <i style={{ width: `${((at + 1) / steps.length) * 100}%` }} />
      </div>
      <header>
        <h1>{t(`${now}.title`)}</h1>
        <p>{t(`${now}.intro`)}</p>
      </header>
      <div ref={content} key={now} className="scr">
        {now === "where" && <Where data={data} onSave={save} busy={busy} />}
        {now === "describe" && <Describe data={data} onSave={save} busy={busy} />}
        {now === "photos" && <Photos data={data} api={api} onChange={load} />}
        {now === "rooms" && (
          <div className="p-owners">
            <PlanEditor studio={{ slug }} />
          </div>
        )}
        {now === "hours" && <Hours data={data} onSave={save} busy={busy} />}
        {now === "booking" && <Booking data={data} onSave={save} busy={busy} />}
        {now === "contact" && <Contact data={data} onSave={save} busy={busy} />}
        {now === "publish" && <Publish data={data} api={api} />}
        {error && (
          <p className="note bad" role="alert">
            {error}
          </p>
        )}
      </div>
      <nav className="mv" aria-label={t("progress")}>
        {at > 0 ? (
          <Link className="bk" href={href(at - 1)}>
            <Icon name="back" flip />
            {t("back")}
          </Link>
        ) : (
          <span />
        )}
        {now !== "publish" && (
          <Link className={form ? "skip2" : "btn"} href={href(at + 1)}>
            {form ? t("skip") : t("next")}
            <Icon name="arrow" flip />
          </Link>
        )}
      </nav>
    </div>
  );
}

type ScreenProps = { data: Listing; onSave: (body: Record<string, unknown>) => void; busy: boolean };

/** One form screen: its fields in a card, and the button that saves and moves on. */
function Screen({ busy, onSubmit, children }: { busy: boolean; onSubmit: (text: (k: string) => string) => void; children: React.ReactNode }) {
  const t = useTranslations("studio.setup");
  return (
    <form
      className="sform"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        onSubmit((k) => String(f.get(k) ?? "").trim());
      }}
    >
      <div className="panel">{children}</div>
      <button className="btn" disabled={busy}>
        {busy ? t("saving") : t("continue")}
      </button>
    </form>
  );
}

function Where({ data, onSave, busy }: ScreenProps) {
  const t = useTranslations("studio.setup");
  const tn = useTranslations("studio.new");
  const tc = useTranslations("cities");
  const [city, setCity] = useState<City>(data.citySlug);
  const centre = CITY_CENTRE[data.citySlug] ?? CITY_CENTRE.beirut;
  const [pos, setPos] = useState<[number, number]>([data.lat ?? centre[0], data.lng ?? centre[1]]);
  return (
    <Screen busy={busy} onSubmit={(text) => onSave({ citySlug: city, address: text("address"), lat: pos[0], lng: pos[1] })}>
      <label>
        {t("city")}
        <select value={city} onChange={(e) => (setCity(e.target.value as City), setPos([...CITY_CENTRE[e.target.value as City]]))}>
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {tc(c)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {tn("address")}
        <input name="address" required minLength={3} maxLength={200} defaultValue={data.address ?? ""} />
      </label>
      <p className="hint">{tn("pin")}</p>
      <PinPicker lat={pos[0]} lng={pos[1]} onPick={(la, lo) => setPos([la, lo])} label={tn("pinLabel")} />
    </Screen>
  );
}

function Describe({ data, onSave, busy }: ScreenProps) {
  const t = useTranslations("studio.setup");
  const tn = useTranslations("studio.new");
  return (
    <Screen
      busy={busy}
      onSubmit={(text) => onSave({ name: text("name"), description: text("description"), ...(text("nameAr") ? { nameAr: text("nameAr") } : {}), ...(text("descriptionAr") || data.descriptionAr ? { descriptionAr: text("descriptionAr") } : {}) })}
    >
      <label>
        {tn("name")}
        <input name="name" required minLength={2} maxLength={100} defaultValue={data.name} />
      </label>
      <label>
        {tn("nameAr")}
        <input name="nameAr" dir="rtl" minLength={2} maxLength={100} defaultValue={data.nameAr} />
      </label>
      <label className="full">
        {tn("description")}
        <textarea name="description" required rows={5} maxLength={2000} placeholder={t("descriptionHint")} defaultValue={data.description} />
      </label>
      <label className="full">
        {tn("descriptionAr")}
        <textarea name="descriptionAr" dir="rtl" rows={5} maxLength={2000} defaultValue={data.descriptionAr} />
      </label>
    </Screen>
  );
}

function Hours({ data, onSave, busy }: ScreenProps) {
  const t = useTranslations("studio.new");
  const locale = useLocale();
  const fresh = data.openingHours.length === 0;
  const [days, setDays] = useState(() =>
    Object.fromEntries(
      DAYS.map((d) => {
        const h = data.openingHours.find((x) => x.weekday === d);
        return [d, { on: h ? true : fresh && d >= 1 && d <= 5, from: h?.opensAt.slice(0, 5) ?? "08:00", to: h?.closesAt.slice(0, 5) ?? "20:00" }];
      }),
    ) as Record<number, { on: boolean; from: string; to: string }>,
  );
  const [wrong, setWrong] = useState("");
  const set = (d: number, v: Partial<{ on: boolean; from: string; to: string }>) => setDays((all) => ({ ...all, [d]: { ...all[d]!, ...v } }));
  const dayName = (d: number) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + d)));
  const submit = () => {
    const open = DAYS.filter((d) => days[d]!.on);
    if (!open.length) return setWrong(t("noDays"));
    if (open.some((d) => days[d]!.to <= days[d]!.from)) return setWrong(t("closeAfterOpen"));
    setWrong("");
    // A day with a break keeps its later hours; this screen edits only the first stretch.
    const later = data.openingHours.filter((h, i, all) => all.findIndex((x) => x.weekday === h.weekday) !== i && days[h.weekday]!.on && h.opensAt.slice(0, 5) >= days[h.weekday]!.to);
    onSave({ openingHours: [...open.map((d) => ({ weekday: d, opensAt: days[d]!.from, closesAt: days[d]!.to })), ...later.map((h) => ({ weekday: h.weekday, opensAt: h.opensAt.slice(0, 5), closesAt: h.closesAt.slice(0, 5) }))] });
  };
  return (
    <Screen busy={busy} onSubmit={submit}>
      <div className="hrs">
        {DAYS.map((d) => (
          <div key={d} className="hr">
            <label className="on">
              <input type="checkbox" checked={days[d]!.on} onChange={(e) => set(d, { on: e.target.checked })} /> {dayName(d)}
            </label>
            <input type="time" aria-label={`${dayName(d)}, ${t("opens")}`} value={days[d]!.from} disabled={!days[d]!.on} onChange={(e) => set(d, { from: e.target.value })} />
            <input type="time" aria-label={`${dayName(d)}, ${t("closes")}`} value={days[d]!.to} disabled={!days[d]!.on} onChange={(e) => set(d, { to: e.target.value })} />
          </div>
        ))}
      </div>
      {wrong && (
        <p className="note bad full" role="alert">
          {wrong}
        </p>
      )}
    </Screen>
  );
}

function Booking({ data, onSave, busy }: ScreenProps) {
  const t = useTranslations("studio.new");
  return (
    <Screen busy={busy} onSubmit={(text) => onSave({ bookingMode: text("mode") })}>
      {(["approval", "instant"] as const).map((m) => (
        <label key={m} className="radio">
          <input type="radio" name="mode" value={m} defaultChecked={data.bookingMode === m} />
          <span>
            <b>{t(m)}</b>
            {t(`${m}Text`)}
          </span>
        </label>
      ))}
    </Screen>
  );
}

function Contact({ data, onSave, busy }: ScreenProps) {
  const t = useTranslations("studio.new");
  const ts = useTranslations("studio.setup");
  const [wrong, setWrong] = useState(false);
  return (
    <Screen busy={busy} onSubmit={(text) => (text("phone") || text("email") ? onSave({ phone: text("phone") || null, email: text("email") || null }) : setWrong(true))}>
      <label>
        {ts("phone")}
        <input name="phone" type="tel" dir="ltr" maxLength={40} placeholder="+961 6 123 456" defaultValue={data.phone ?? ""} />
      </label>
      <label>
        {ts("email")}
        <input name="email" type="email" dir="ltr" maxLength={200} defaultValue={data.email ?? ""} />
      </label>
      <p className={wrong ? "note bad full" : "hint"} role={wrong ? "alert" : undefined}>
        {t("oneContact")}
      </p>
    </Screen>
  );
}

function Photos({ data, api, onChange }: { data: Listing; api: string; onChange: () => Promise<void> }) {
  const t = useTranslations("studio.setup");
  const [sending, setSending] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const add = async (files: File[]) => {
    const list = files.filter((f) => f.type.startsWith("image/"));
    setError("");
    setSending(list.length);
    for (const file of list) {
      try {
        const body = new FormData();
        body.append("file", await shrink(file), "photo.jpg");
        const res = await send(`${api}/photos`, "POST", body);
        if (!res.ok) setError(res.message ?? t("photoFailed"));
      } catch {
        setError(t("photoFailed"));
      }
      setSending((n) => n - 1);
      await onChange();
    }
  };
  // One change at a time: a new order has to name exactly the photos that are there.
  const change = async (job: Promise<{ ok: boolean }>) => {
    setBusy(true);
    setError((await job).ok ? "" : t("failed"));
    await onChange();
    setBusy(false);
  };
  const cover = (id: string) => change(send(`${api}/photos/order`, "PUT", { ids: [id, ...data.photos.map((p) => p.id).filter((x) => x !== id)] }));

  return (
    <div className="phs">
      <button
        type="button"
        className="drop"
        disabled={busy || sending > 0}
        onClick={() => input.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void add([...e.dataTransfer.files]);
        }}
      >
        <Icon name="photo" />
        <b>{sending ? t("sendingPhotos", { n: sending }) : t("addPhotos")}</b>
        <span>{t("photoHint")}</span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void add([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
      {data.photos.length > 0 && (
        <ul>
          {data.photos.map((p, i) => (
            <li key={p.id}>
              <Photo src={p.url} alt={t("photoN", { n: i + 1 })} sizes="20rem" />
              {i === 0 ? (
                <span className="cv">{t("cover")}</span>
              ) : (
                <button type="button" className="cv" disabled={busy || sending > 0} onClick={() => void cover(p.id)}>
                  {t("makeCover")}
                </button>
              )}
              <button type="button" className="rm2" disabled={busy || sending > 0} aria-label={t("removePhoto", { n: i + 1 })} onClick={() => void change(send(`${api}/photos/${p.id}`, "DELETE"))}>
                <Icon name="plus" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Publish({ data, api }: { data: Listing; api: string }) {
  const t = useTranslations("studio.setup");
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const done = data.steps.filter((s) => s.done).length;

  const submit = async () => {
    setBusy(true);
    const res = await send(`${api}/submit`, "POST");
    setBusy(false);
    if (res.ok) return setSent(true);
    setError(res.message ?? t("failed"));
  };
  const remove = async () => {
    if (!(await confirm({ title: t("removeTitle", { name: data.name }), body: t("removeBody"), yes: t("remove"), danger: true }))) return;
    const res = await send(api, "DELETE");
    if (res.ok) router.push("/studio");
    else setError(res.message ?? t("failed"));
  };

  if (sent)
    return (
      <div className="panel sentok" role="status">
        <Icon name="check" />
        <h2>{t("sentTitle", { name: data.name })}</h2>
        <p>{t("sentText")}</p>
        <Link className="btn" href="/studio">
          {t("toDashboard")}
        </Link>
      </div>
    );
  return (
    <>
      <div className="panel ready">
        <p>{t("count", { done, total: data.steps.length })}</p>
        <div className="prog" aria-hidden="true">
          <i style={{ width: `${(done / data.steps.length) * 100}%` }} />
        </div>
        <ol>
          {data.steps.map((s, i) => (
            <li key={s.key} className={s.done ? "ok" : undefined}>
              <i>{s.done ? <Icon name="check" /> : <span className="num">{i + 1}</span>}</i>
              <span>
                <b>{t(`${s.key}.short`)}</b>
                <small>{t(`${s.key}.ask`)}</small>
              </span>
              <Link className="btn soft" href={`/studio/${data.slug}/setup?step=${s.key}`}>
                {s.done ? t("change") : t("do")}
              </Link>
            </li>
          ))}
        </ol>
      </div>
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
      <div className="mf">
        <button type="button" className="btn" disabled={!data.ready || busy} onClick={() => void submit()}>
          {busy ? t("saving") : t("publish.button")}
        </button>
        {data.status === "draft" && (
          <button type="button" className="btn soft" onClick={() => void remove()}>
            {t("remove")}
          </button>
        )}
      </div>
      {!data.ready && <p className="hint">{t("notReady")}</p>}
      {dialog}
    </>
  );
}
