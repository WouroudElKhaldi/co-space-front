"use client";

import { useEffect, useState } from "react";
import { Photo } from "@/components/ui/photo";

type Hour = { time: string; text: string; src: string };

const EVERY = 5500;

/** One photo for the hour that is picked, and the whole day listed beside it. It steps through the day by itself until someone picks an hour. */
export function DayTimeline({ hours, label }: { hours: Hour[]; label: string }) {
  const [on, setOn] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setTimeout(() => setOn((i) => (i + 1) % hours.length), EVERY);
    return () => clearTimeout(id);
  }, [auto, on, hours.length]);

  const pick = (i: number) => {
    setAuto(false);
    setOn(i);
  };

  return (
    <div className="hours">
      <div className="pic" aria-hidden="true">
        {hours.map((h, i) => (
          <div key={h.time} className={i === on ? "on" : undefined}>
            <Photo src={h.src} sizes="(max-width: 820px) 100vw, 55vw" />
          </div>
        ))}
        <b className="num">{hours[on]!.time}</b>
      </div>
      <ol aria-label={label}>
        {hours.map((h, i) => (
          <li key={h.time}>
            <button type="button" aria-current={i === on ? "true" : undefined} onClick={() => pick(i)} onMouseEnter={() => pick(i)} onFocus={() => pick(i)}>
              <b className="num">{h.time}</b>
              <span>{h.text}</span>
              {i === on && auto && <i key={on} style={{ animationDuration: `${EVERY}ms` }} />}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
