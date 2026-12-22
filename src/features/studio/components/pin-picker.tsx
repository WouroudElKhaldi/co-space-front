"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { useEffect, useRef } from "react";
import { useTheme } from "@/components/ui/use-theme";
import { loadMap, mapStyle } from "@/components/map/load-map";

type Props = { lat: number; lng: number; onPick: (lat: number, lng: number) => void; label: string };

/** A map where the owner clicks to put the pin on their door. */
export function PinPicker({ lat, lng, onPick, label }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const pin = useRef<Marker | null>(null);
  const theme = useTheme();
  const first = useRef({ theme, lat, lng });
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  });

  useEffect(() => {
    let gone = false;
    loadMap(box.current).then((lib) => {
      if (gone || !box.current) return;
      const f = first.current;
      const m = new lib.Map({ container: box.current, style: mapStyle(f.theme), center: [f.lng, f.lat], zoom: 13, cooperativeGestures: true });
      const el = document.createElement("div");
      el.className = "map-pin";
      el.textContent = "●";
      pin.current = new lib.Marker({ element: el, draggable: true }).setLngLat([f.lng, f.lat]).addTo(m);
      pin.current.on("dragend", () => {
        const p = pin.current!.getLngLat();
        pick.current(p.lat, p.lng);
      });
      m.on("click", (e) => {
        pin.current?.setLngLat(e.lngLat);
        pick.current(e.lngLat.lat, e.lngLat.lng);
      });
      map.current = m;
    });
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    pin.current?.setLngLat([lng, lat]);
    map.current?.easeTo({ center: [lng, lat] });
  }, [lat, lng]);

  useEffect(() => {
    if (theme !== first.current.theme) map.current?.setStyle(mapStyle(theme));
  }, [theme]);

  return (
    <div className="map-box" role="img" aria-label={label}>
      <div ref={box} style={{ width: "100%", height: "100%" }} />
    </div>
  );
}
