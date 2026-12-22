"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { useLocale } from "next-intl";
import { useEffect, useRef } from "react";
import { loadMap, mapStyle } from "@/components/map/load-map";
import { useTheme } from "@/components/ui/use-theme";
import { useRouter } from "@/i18n/navigation";
import { money, type SpaceItem } from "./types";

type Props = { spaces: SpaceItem[]; hot: string | null; onHover: (slug: string | null) => void; visible: boolean };

/** All the spaces on one map. Each pin is a small label with the name and the price; hovering one lights its card. */
export function SpacesMap({ spaces, hot, onHover, visible }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const pins = useRef<{ slug: string; el: HTMLElement; marker: Marker }[]>([]);
  const lib = useRef<Awaited<ReturnType<typeof loadMap>> | null>(null);
  const theme = useTheme();
  const shownTheme = useRef(theme);
  const locale = useLocale();
  const router = useRouter();
  const hover = useRef(onHover);
  useEffect(() => {
    hover.current = onHover;
  }, [onHover]);

  useEffect(() => {
    let gone = false;
    loadMap(box.current).then((m) => {
      if (gone || !box.current) return;
      lib.current = m;
      map.current = new m.Map({ container: box.current, style: mapStyle(shownTheme.current), center: [35.6, 34.1], zoom: 8, cooperativeGestures: true });
      map.current.once("load", () => map.current?.resize());
      // Tell the pins effect the map now exists.
      map.current.fire("ready" as never);
    });
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (theme !== shownTheme.current) {
      shownTheme.current = theme;
      map.current?.setStyle(mapStyle(theme));
    }
  }, [theme]);

  useEffect(() => {
    const draw = () => {
      const m = map.current;
      const l = lib.current;
      if (!m || !l) return false;
      pins.current.forEach((p) => p.marker.remove());
      pins.current = spaces.map((s) => {
        const el = document.createElement("a");
        el.className = "pin";
        el.href = `/${locale}/spaces/${s.slug}`;
        // The price is always shown; the name appears when the pin or its card is hovered.
        const price = document.createElement("b");
        price.textContent = s.fromPriceCents != null ? money(s.fromPriceCents, s.currency, locale) : "·";
        const name = document.createElement("span");
        name.textContent = s.name;
        el.append(price, name);
        el.onmouseenter = () => hover.current(s.slug);
        el.onmouseleave = () => hover.current(null);
        el.onclick = (e) => {
          e.preventDefault();
          router.push(`/spaces/${s.slug}`);
        };
        return { slug: s.slug, el, marker: new l.Marker({ element: el, anchor: "bottom" }).setLngLat([s.lng, s.lat]).addTo(m) };
      });
      if (spaces.length) {
        const b = new l.LngLatBounds();
        spaces.forEach((s) => b.extend([s.lng, s.lat]));
        m.fitBounds(b, { padding: 60, maxZoom: 13.5, duration: 700 });
      }
      return true;
    };
    if (draw()) return;
    // The map library is still loading; try again as soon as the map exists.
    const wait = setInterval(() => draw() && clearInterval(wait), 150);
    return () => clearInterval(wait);
  }, [spaces, locale, router]);

  useEffect(() => {
    pins.current.forEach((p) => p.el.classList.toggle("hot", p.slug === hot));
  }, [hot, spaces]);

  useEffect(() => {
    if (visible) {
      // Opened with the button on a phone: bring it into view, which also starts it.
      box.current?.scrollIntoView({ block: "center" });
      map.current?.resize();
    }
  }, [visible]);

  return <div ref={box} style={{ position: "absolute", inset: 0 }} />;
}
