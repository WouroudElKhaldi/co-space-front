"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef } from "react";
import { useTheme } from "@/components/ui/use-theme";
import { loadMap, mapStyle } from "./load-map";

type Props = { lng: number; lat: number; zoom?: number; label: string };

/** A small map with one labelled pin. */
export function PlaceMap({ lng, lat, zoom = 12.2, label }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const theme = useTheme();
  const first = useRef(theme);

  useEffect(() => {
    let gone = false;
    loadMap(box.current).then((lib) => {
      if (gone || !box.current) return;
      const m = new lib.Map({ container: box.current, style: mapStyle(first.current), center: [lng, lat], zoom, cooperativeGestures: true });
      const pin = document.createElement("div");
      pin.className = "map-pin";
      pin.textContent = label;
      new lib.Marker({ element: pin }).setLngLat([lng, lat]).addTo(m);
      map.current = m;
    });
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
    };
  }, [lng, lat, zoom, label]);

  useEffect(() => {
    if (theme !== first.current) map.current?.setStyle(mapStyle(theme));
  }, [theme]);

  // The outer box is sized by our styles; the library's own styles apply to the inner one.
  return (
    <div className="map-box" role="img" aria-label={label}>
      <div ref={box} style={{ width: "100%", height: "100%" }} />
    </div>
  );
}
