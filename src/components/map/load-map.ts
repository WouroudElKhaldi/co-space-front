import type maplibregl from "maplibre-gl";

type Maplibre = typeof maplibregl;

let loading: Promise<Maplibre> | null = null;

/** The map library is only downloaded when a map is on screen. */
export function loadMap(): Promise<Maplibre> {
  loading ??= import("maplibre-gl").then((m) => {
    const lib = m.default;
    // Arabic names on the map need this plugin; it loads only when the first Arabic label shows.
    lib.setRTLTextPlugin("https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js", true);
    return lib;
  });
  return loading;
}

/** Free map styles from OpenFreeMap, no key needed. */
export const mapStyle = (theme: "light" | "dark") => `https://tiles.openfreemap.org/styles/${theme === "dark" ? "dark" : "bright"}`;
