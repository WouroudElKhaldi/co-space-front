"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

const ARRIVALS = [
  { at: "09:00", who: "Karim", what: "desk" },
  { at: "10:30", who: "Sally", what: "pod" },
  { at: "12:00", who: "Omar", what: "room" },
  { at: "14:00", who: "Lynn", what: "lounge" },
] as const;
const BUSY = [20, 45, 70, 85, 90, 60, 75, 95, 88, 70, 60, 45, 30, 15];

/** A sample of the owner's day, and a calculator for what a space could earn. Sample data only. */
export function DayPreview() {
  const t = useTranslations("owners.day");
  const [here, setHere] = useState<Set<number>>(new Set([0]));
  const [desks, setDesks] = useState(14);
  const [price, setPrice] = useState(14);
  const [full, setFull] = useState(50);
  const toggle = (i: number) =>
    setHere((s) => {
      const n = new Set(s);
      if (!n.delete(i)) n.add(i);
      return n;
    });

  return (
    <>
      <div className="dash">
        <div className="cardx">
          <h3>{t("arriving")}</h3>
          <ul className="arr">
            {ARRIVALS.map((a, i) => (
              <li key={a.at}>
                <b className="num">{a.at}</b>
                <span>
                  <b>{a.who}</b>
                  <br />
                  {t(`what.${a.what}`)}
                </span>
                <button aria-pressed={here.has(i)} onClick={() => toggle(i)}>
                  {here.has(i) ? t("here") : t("checkIn")}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="cardx">
          <h3>{t("howFull")}</h3>
          <div className="hrs2" role="img" aria-label={t("howFull")}>
            {BUSY.map((v, i) => (
              <i key={i} className={i === 2 ? "n" : ""} style={{ height: `${v}%` }} />
            ))}
          </div>
          <div className="dl">
            <span>08:00</span>
            <span>15:00</span>
            <span>22:00</span>
          </div>
        </div>
      </div>

      <div className="cardx earn">
        <div>
          <h3>{t("earn")}</h3>
          <label>
            <span>{t("desks")}</span>
            <b className="num">{desks}</b>
            <input type="range" min={4} max={60} value={desks} aria-label={t("desks")} onChange={(e) => setDesks(+e.target.value)} />
          </label>
          <label>
            <span>{t("pricePerDay")}</span>
            <b className="num">${price}</b>
            <input type="range" min={5} max={40} value={price} aria-label={t("pricePerDay")} onChange={(e) => setPrice(+e.target.value)} />
          </label>
          <label>
            <span>{t("howFullAvg")}</span>
            <b className="num">{full}%</b>
            <input type="range" min={10} max={100} step={5} value={full} aria-label={t("howFullAvg")} onChange={(e) => setFull(+e.target.value)} />
          </label>
        </div>
        <div>
          <strong className="num" aria-live="polite">${Math.round((desks * price * full * 22) / 100).toLocaleString("en")}</strong>
          <span>{t("month")}</span>
        </div>
      </div>
    </>
  );
}
